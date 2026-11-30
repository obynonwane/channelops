import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, desc, count, sql, ilike, and, isNull, gte } from 'drizzle-orm';
import { randomBytes, createHmac, timingSafeEqual } from 'crypto';
import { getDb } from '../database.js';
import {
  orgs,
  users,
  planConfigs,
  adminAuditLog,
  trialEvents,
  adminUsers,
  adminSessions,
  orgOverrideHistory,
  featureFlags,
  orgFeatureOverrides,
  adminApprovalQueue,
  adminImpersonationSessions,
  systemSettings,
  blockList,
  announcements as announcementsTable,
  deliveryLog,
} from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { invalidateAppNameCache, invalidateLogoUrlCache, getAppName, getLogoUrl } from '../db/lib/system-settings.js';
import { wrapEmail } from '../services/email-templates.js';
import { webAppUrl } from '../lib/web-url.js';

type AdminVars = { adminRole: 'admin' | 'superadmin' };

// ── JWT helpers ──────────────────────────────────────────────────────────────
// ADMIN_JWT_SECRET must be set to a random secret (e.g. openssl rand -base64 32).
// It is intentionally separate from ADMIN_PASSWORD / SUPER_ADMIN_PASSWORD so
// that credential rotation does not invalidate sessions, and vice versa.

function adminJwtSecret(): string {
  const secret = process.env['ADMIN_JWT_SECRET'];
  if (!secret) throw new Error('ADMIN_JWT_SECRET is not set. Generate one with: openssl rand -base64 32');
  return secret;
}

function signToken(payload: Record<string, unknown>, ttlMs: number): string {
  const jti = randomBytes(16).toString('hex');
  const full = { ...payload, jti, iat: Date.now(), exp: Date.now() + ttlMs };
  const data = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = createHmac('sha256', adminJwtSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac('sha256', adminJwtSecret()).update(data).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  let payload: T & { exp?: number };
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString()) as T & { exp?: number };
  } catch {
    return null;
  }
  if (typeof payload.exp === 'number' && Date.now() > payload.exp) return null;
  return payload;
}

export function verifyAdminToken(
  token: string,
): { userId: string; email: string; role: 'admin' | 'superadmin' | 'growth' } | null {
  type P = { role?: string; userId?: string; email?: string };
  const payload = verifyToken<P>(token);
  if (!payload) return null;
  const role = payload.role;
  if (role !== 'admin' && role !== 'superadmin' && role !== 'growth') return null;
  return { userId: payload.userId ?? '', email: payload.email ?? '', role };
}

const ROLE_MAP: Record<string, 'superadmin' | 'admin' | 'growth'> = {
  super_admin: 'superadmin',
  growth: 'growth',
  support: 'admin',
};

// ── Public: POST /admin/auth/login ───────────────────────────────────────────
// Step 1: verify credentials → send OTP email → return pending token.
// Named-user logins always require a second factor (OTP sent to their email).

export async function handleAdminAuthLogin(c: Context) {
  let body: { email?: string; password?: string };
  try {
    body = (await c.req.json()) as { email?: string; password?: string };
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  if (!body.email?.trim() || !body.password) {
    return c.json({ error: 'Email and password required' }, 400);
  }

  const db = getDb();
  const user = await db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.email, body.email.trim().toLowerCase()), isNull(adminUsers.deactivatedAt)),
    columns: { id: true, email: true, name: true, role: true, passwordHash: true },
  });

  // Always bcrypt-compare to prevent timing-based user enumeration
  const dummyHash = '$2b$12$invalidsaltinvalidsaltinvalidsa.invalidhashpadding0123456';
  const bcrypt = await import('bcryptjs');
  const valid = await bcrypt.compare(body.password, user?.passwordHash ?? dummyHash);
  if (!user || !valid) return c.json({ error: 'Invalid credentials' }, 401);

  // Generate 6-digit OTP and hash it (bcrypt cost 8) so it can't be extracted
  // from the pending token even if it's captured in transit
  const otp = String(100000 + (randomBytes(3).readUIntBE(0, 3) % 900000));
  const otpHash = await bcrypt.hash(otp, 8);
  const role = ROLE_MAP[user.role] ?? 'admin';

  const pendingToken = signToken(
    { kind: 'otp_challenge', userId: user.id, email: user.email, name: user.name, role, otpHash },
    10 * 60 * 1000, // 10 minutes
  );

  // Send OTP email — non-fatal: log and still return token so login isn't broken
  // if email provider is down during dev
  try {
    const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);
    await sendEmail({
      to: user.email,
      subject: `${an} Admin — verification code`,
      html: wrapEmail({
        appName: `${an} Admin`,
        ...(logo && { logoUrl: logo }),
        heading: 'Your sign-in verification code',
        body: `
<p style="margin:0 0 16px;">Hi ${user.name},</p>
<p style="margin:0 0 16px;">Your admin verification code is:</p>
<p style="margin:0 0 20px;font-size:36px;font-weight:700;letter-spacing:10px;color:#C84000;text-align:center;">${otp}</p>
<p style="margin:0;font-size:13px;color:#6B6560;">This code expires in <strong>10 minutes</strong>. If you did not attempt to sign in, contact your team immediately.</p>`,
        footerText: `You received this because someone attempted to sign in to the ${an} Admin panel.`,
      }),
      text: `Your ${an} Admin verification code is: ${otp}\n\nExpires in 10 minutes.`,
      fromName: `${an} Admin`,
    });
  } catch (err) {
    console.error('[admin-auth] Failed to send OTP email:', err);
  }

  return c.json({ step: 'verify', pendingToken });
}

// ── Public: POST /admin/auth/verify ──────────────────────────────────────────
// Step 2: submit OTP code + pending token → receive full session token.

export async function handleAdminAuthVerify(c: Context) {
  let body: { pendingToken?: string; code?: string };
  try {
    body = (await c.req.json()) as { pendingToken?: string; code?: string };
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  if (!body.pendingToken || !body.code) {
    return c.json({ error: 'Pending token and code are required' }, 400);
  }

  type OtpPayload = { kind?: string; userId?: string; email?: string; name?: string; role?: string; otpHash?: string };
  const payload = verifyToken<OtpPayload>(body.pendingToken);

  if (!payload || payload.kind !== 'otp_challenge' || !payload.otpHash || !payload.userId) {
    return c.json({ error: 'Invalid or expired verification token' }, 401);
  }

  const bcrypt = await import('bcryptjs');
  const codeValid = await bcrypt.compare(body.code.trim(), payload.otpHash);
  if (!codeValid) return c.json({ error: 'Invalid code' }, 401);

  const role = payload.role;
  if (role !== 'admin' && role !== 'superadmin' && role !== 'growth') {
    return c.json({ error: 'Invalid role in token' }, 401);
  }

  const sessionHours = parseInt(process.env['ADMIN_SESSION_HOURS'] ?? '8', 10);
  const token = signToken({ userId: payload.userId, email: payload.email ?? '', role }, sessionHours * 3600 * 1000);

  const db = getDb();
  await db.update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, payload.userId));

  // Record session for revocation support
  type TokenPayload = { jti?: string; exp?: number };
  const tokenPayload = verifyToken<TokenPayload>(token);
  if (tokenPayload?.jti) {
    await db
      .insert(adminSessions)
      .values({
        jti: tokenPayload.jti,
        userId: payload.userId,
        email: payload.email ?? '',
        role: role,
        expiresAt: new Date(tokenPayload.exp ?? Date.now() + sessionHours * 3600 * 1000),
      })
      .onConflictDoNothing()
      .catch(() => {});
  }

  return c.json({ token, role, email: payload.email ?? '', name: payload.name ?? '' });
}

// ── Public: GET /admin/auth/status ───────────────────────────────────────────
// Returns whether the system is in bootstrap mode (no named admin accounts yet).
// Bootstrap mode is the only time shared env-var passwords are accepted at login.

export async function handleAdminAuthStatus(c: Context) {
  const db = getDb();
  const anyAdmin = await db.query.adminUsers.findFirst({
    where: isNull(adminUsers.deactivatedAt),
    columns: { id: true },
  });
  return c.json({ bootstrapOnly: !anyAdmin });
}

// ── Public: GET /admin/auth/setup?token=... ───────────────────────────────────
// Returns the invitee's name + email so the setup page can greet them.

export async function handleAdminAuthSetupGet(c: Context) {
  const token = c.req.query('token');
  if (!token) return c.json({ error: 'Token required' }, 400);

  const db = getDb();
  const user = await db.query.adminUsers.findFirst({
    where: eq(adminUsers.inviteToken, token),
    columns: { name: true, email: true, role: true, inviteExpiresAt: true, passwordHash: true },
  });

  if (!user) return c.json({ error: 'Invalid or expired invite link' }, 404);
  if (user.passwordHash) return c.json({ error: 'Account already set up. Sign in instead.' }, 409);
  if (user.inviteExpiresAt && new Date() > user.inviteExpiresAt) {
    return c.json({ error: 'Invite link has expired. Ask a Super Admin to resend your invite.' }, 410);
  }

  return c.json({ name: user.name, email: user.email, role: user.role });
}

// ── Public: POST /admin/auth/setup ────────────────────────────────────────────
// Invitee sets their password, activating their account.

export async function handleAdminAuthSetupPost(c: Context) {
  let body: { token?: string; password?: string };
  try {
    body = (await c.req.json()) as { token?: string; password?: string };
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  if (!body.token || !body.password) return c.json({ error: 'Token and password are required' }, 400);
  if (body.password.length < 12) return c.json({ error: 'Password must be at least 12 characters' }, 400);

  const db = getDb();
  const user = await db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.inviteToken, body.token), isNull(adminUsers.deactivatedAt)),
    columns: { id: true, email: true, name: true, role: true, inviteExpiresAt: true, passwordHash: true },
  });

  if (!user) return c.json({ error: 'Invalid or expired invite link' }, 404);
  if (user.passwordHash) return c.json({ error: 'Account already set up. Sign in instead.' }, 409);
  if (user.inviteExpiresAt && new Date() > user.inviteExpiresAt) {
    return c.json({ error: 'Invite link has expired. Ask a Super Admin to resend your invite.' }, 410);
  }

  const bcrypt = await import('bcryptjs');
  const passwordHash = await bcrypt.hash(body.password, 12);

  await db
    .update(adminUsers)
    .set({ passwordHash, inviteToken: null, inviteExpiresAt: null, lastLoginAt: new Date() })
    .where(eq(adminUsers.id, user.id));

  return c.json({ ok: true, email: user.email });
}

// ── Public: POST /admin/auth/forgot ──────────────────────────────────────────
// Sends a password-reset email. Always returns 200 to avoid user enumeration.

export async function handleAdminAuthForgot(c: Context) {
  let body: { email?: string };
  try {
    body = (await c.req.json()) as { email?: string };
  } catch {
    return c.json({ ok: true });
  }

  const email = (body.email ?? '').trim().toLowerCase();
  if (!email) return c.json({ ok: true });

  const db = getDb();
  const user = await db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.email, email), isNull(adminUsers.deactivatedAt)),
    columns: { id: true, name: true, email: true, passwordHash: true },
  });

  if (!user || !user.passwordHash) return c.json({ ok: true }); // no account or invite not accepted

  const resetToken = randomBytes(36).toString('base64url');
  const resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await db.update(adminUsers).set({ resetToken, resetTokenExpiresAt }).where(eq(adminUsers.id, user.id));

  const appUrl = (process.env['ADMIN_APP_URL'] ?? process.env['APP_URL'] ?? '').replace(/\/$/, '');
  const resetUrl = `${appUrl}/reset-password?token=${resetToken}`;

  try {
    const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);
    await sendEmail({
      to: user.email,
      subject: `Reset your ${an} admin password`,
      html: wrapEmail({
        appName: `${an} Admin`,
        ...(logo && { logoUrl: logo }),
        heading: 'Reset your admin password',
        body: `
<p style="margin:0 0 16px;">Hi ${user.name},</p>
<p style="margin:0 0 20px;">Someone requested a password reset for your ${an} Admin account. Click the button below to choose a new password. The link expires in <strong>1 hour</strong>.</p>
<p style="margin:0;font-size:13px;color:#6B6560;">If you didn't request this, you can safely ignore this email.</p>`,
        cta: { label: 'Reset password →', url: resetUrl },
        footerText: `You received this because a password reset was requested for your ${an} Admin account.`,
      }),
      text: `Reset your ${an} Admin password: ${resetUrl}\n\nThis link expires in 1 hour.`,
    });
  } catch {
    // Don't leak email-send failures — token is already saved so admin can retry
  }

  return c.json({ ok: true });
}

// ── Public: GET /admin/auth/reset ─────────────────────────────────────────────
// Verifies a reset token before showing the form.

export async function handleAdminAuthResetGet(c: Context) {
  const token = c.req.query('token');
  if (!token) return c.json({ error: 'Token required' }, 400);

  const db = getDb();
  const user = await db.query.adminUsers.findFirst({
    where: eq(adminUsers.resetToken, token),
    columns: { name: true, email: true, resetTokenExpiresAt: true },
  });

  if (!user) return c.json({ error: 'Invalid or expired reset link' }, 404);
  if (user.resetTokenExpiresAt && new Date() > user.resetTokenExpiresAt) {
    return c.json({ error: 'Reset link has expired. Request a new one.' }, 410);
  }

  return c.json({ name: user.name, email: user.email });
}

// ── Public: POST /admin/auth/reset ────────────────────────────────────────────
// Sets a new password, clears the reset token.

export async function handleAdminAuthResetPost(c: Context) {
  let body: { token?: string; password?: string };
  try {
    body = (await c.req.json()) as { token?: string; password?: string };
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  if (!body.token || !body.password) return c.json({ error: 'Token and password are required' }, 400);
  if (body.password.length < 12) return c.json({ error: 'Password must be at least 12 characters' }, 400);

  const db = getDb();
  const user = await db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.resetToken, body.token), isNull(adminUsers.deactivatedAt)),
    columns: { id: true, email: true, resetTokenExpiresAt: true },
  });

  if (!user) return c.json({ error: 'Invalid or expired reset link' }, 404);
  if (user.resetTokenExpiresAt && new Date() > user.resetTokenExpiresAt) {
    return c.json({ error: 'Reset link has expired. Request a new one.' }, 410);
  }

  const bcrypt = await import('bcryptjs');
  const passwordHash = await bcrypt.hash(body.password, 12);

  await db
    .update(adminUsers)
    .set({ passwordHash, resetToken: null, resetTokenExpiresAt: null })
    .where(eq(adminUsers.id, user.id));

  return c.json({ ok: true });
}

// ── Public: POST /admin/auth/logout ──────────────────────────────────────────
// Revokes the current admin session by setting revokedAt on the adminSessions
// row. Subsequent requests with the same token are rejected by the middleware.

export async function handleAdminAuthLogout(c: Context) {
  const auth = c.req.header('Authorization');
  if (!auth?.startsWith('Bearer ')) return c.json({ ok: true }); // already logged out

  const bearer = auth.slice(7);
  const payload = verifyAdminToken(bearer);
  if (!payload) return c.json({ ok: true }); // token already invalid

  type JtiPayload = { jti?: string };
  const raw = verifyToken<JtiPayload>(bearer);
  if (raw?.jti) {
    const db = getDb();
    await db
      .update(adminSessions)
      .set({ revokedAt: new Date() })
      .where(eq(adminSessions.jti, raw.jti))
      .catch(() => {});
  }

  return c.json({ ok: true });
}

export const adminRoute = new Hono<{ Variables: AdminVars }>();

// ── Auth ────────────────────────────────────────────────────────────────────

adminRoute.use('*', async (c, next) => {
  const adminKey = process.env['ADMIN_API_KEY'];
  const superKey = process.env['SUPER_ADMIN_API_KEY'];

  const auth = c.req.header('Authorization');
  if (!auth?.startsWith('Bearer ')) return c.json({ error: 'Unauthorized' }, 401);
  const bearer = auth.slice(7);

  if (superKey && bearer === superKey) {
    c.set('adminRole', 'superadmin');
  } else if (adminKey && bearer === adminKey) {
    c.set('adminRole', 'admin');
  } else {
    const payload = verifyAdminToken(bearer);
    if (!payload) return c.json({ error: 'Unauthorized' }, 401);

    // Check session revocation if JWT carries a jti
    type JtiPayload = { jti?: string };
    const raw = verifyToken<JtiPayload>(bearer);
    if (raw?.jti) {
      const db2 = getDb();
      const session = await db2.query.adminSessions.findFirst({
        where: eq(adminSessions.jti, raw.jti),
        columns: { revokedAt: true, id: true },
      });
      if (session?.revokedAt) return c.json({ error: 'Session has been revoked' }, 401);
      if (session?.id) {
        // Update last_seen_at periodically (non-blocking)
        db2
          .update(adminSessions)
          .set({ lastSeenAt: new Date() })
          .where(eq(adminSessions.jti, raw.jti))
          .catch(() => {});
      }
    }

    // growth maps to admin at the API level; frontend gates growth-specific UI
    c.set('adminRole', payload.role === 'superadmin' ? 'superadmin' : 'admin');
  }

  // Bypass RLS for admin routes — admin accesses cross-org data by design
  const db = getDb();
  try {
    await db.execute(sql`SELECT set_config('app.admin_bypass', 'true', false)`);
  } catch {
    /* non-fatal */
  }

  await next();

  try {
    await db.execute(sql`SELECT set_config('app.admin_bypass', 'false', false)`);
  } catch {
    /* non-fatal */
  }
});

// ── Helper: write audit log entry ───────────────────────────────────────────

async function logAction(params: {
  role: 'admin' | 'superadmin';
  actorEmail: string | undefined;
  action: string;
  targetType?: string;
  targetId?: string;
  targetName?: string;
  beforeState?: unknown;
  afterState?: unknown;
  reason?: string;
}) {
  try {
    const db = getDb();
    await db.insert(adminAuditLog).values({
      actorRole: params.role,
      action: params.action,
      ...(params.actorEmail && { actorEmail: params.actorEmail }),
      ...(params.targetType && { targetType: params.targetType }),
      ...(params.targetId && { targetId: params.targetId }),
      ...(params.targetName && { targetName: params.targetName }),
      ...(params.beforeState !== undefined && { beforeState: params.beforeState as Record<string, unknown> }),
      ...(params.afterState !== undefined && { afterState: params.afterState as Record<string, unknown> }),
      ...(params.reason && { reason: params.reason }),
    });
  } catch {
    // audit log failure must not block the main action
  }
}

function getActorEmail(c: { req: { header: (h: string) => string | undefined } }): string | undefined {
  return c.req.header('X-Admin-Email') ?? undefined;
}

// ── GET /admin/orgs ─────────────────────────────────────────── both roles ──

adminRoute.get('/orgs', async (c) => {
  const db = getDb();
  const search = c.req.query('search');
  let query = db
    .select({
      id: orgs.id,
      slug: orgs.slug,
      name: orgs.name,
      plan: orgs.plan,
      trialEndsAt: orgs.trialEndsAt,
      emergencyStopActive: orgs.emergencyStopActive,
      suspendedAt: orgs.suspendedAt,
      suspendedReason: orgs.suspendedReason,
      stripeCustomerId: orgs.stripeCustomerId,
      createdAt: orgs.createdAt,
    })
    .from(orgs)
    .$dynamic();

  if (search) {
    query = query.where(ilike(orgs.name, `%${search}%`));
  }

  const allOrgs = await query.orderBy(desc(orgs.createdAt));
  return c.json({ orgs: allOrgs, adminRole: c.get('adminRole') });
});

// ── GET /admin/orgs/:id ─────────────────────────────────────── both roles ──

adminRoute.get('/orgs/:id', async (c) => {
  const db = getDb();
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, c.req.param('id')) });
  if (!org) return c.json({ error: 'Not found' }, 404);
  const members = await db
    .select({ id: users.id, email: users.email, name: users.name, orgRole: users.orgRole, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.orgId, org.id));
  return c.json({ org, members });
});

// ── PATCH /admin/orgs/:id ───────────────────────────────── role-gated ──────
//   plan change → both roles
//   limit overrides, emergency stop, suspension → super admin only

const orgPatchSchema = z.object({
  plan: z.enum(['trial', 'starter', 'pro', 'growth', 'scale', 'enterprise']).optional(),
  planOverrideChannels: z.number().int().nullable().optional(),
  planOverrideSeats: z.number().int().nullable().optional(),
  planOverrideSpaces: z.number().int().nullable().optional(),
  emergencyStopActive: z.boolean().optional(),
  reason: z.string().optional(),
});

adminRoute.patch('/orgs/:id', zValidator('json', orgPatchSchema), async (c) => {
  const db = getDb();
  const body = c.req.valid('json');
  const role = c.get('adminRole');
  const orgId = c.req.param('id');

  const superOnly =
    body.planOverrideChannels !== undefined ||
    body.planOverrideSeats !== undefined ||
    body.planOverrideSpaces !== undefined ||
    body.emergencyStopActive !== undefined;

  if (superOnly && role !== 'superadmin') {
    return c.json({ error: 'Super admin access required for limit overrides and emergency stop' }, 403);
  }

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);

  const updates: Record<string, unknown> = {};
  if (body.plan !== undefined) updates['plan'] = body.plan;
  if (body.planOverrideChannels !== undefined) updates['planOverrideChannels'] = body.planOverrideChannels;
  if (body.planOverrideSeats !== undefined) updates['planOverrideSeats'] = body.planOverrideSeats;
  if (body.planOverrideSpaces !== undefined) updates['planOverrideSpaces'] = body.planOverrideSpaces;
  if (body.emergencyStopActive !== undefined) {
    updates['emergencyStopActive'] = body.emergencyStopActive;
    updates['emergencyStopAt'] = body.emergencyStopActive ? new Date() : null;
  }
  if (Object.keys(updates).length === 0) return c.json({ error: 'No fields to update' }, 400);

  const [updated] = await db.update(orgs).set(updates).where(eq(orgs.id, orgId)).returning();
  if (!updated) return c.json({ error: 'Not found' }, 404);

  const beforeState: Record<string, unknown> = {};
  const afterState: Record<string, unknown> = {};
  for (const key of Object.keys(updates)) {
    beforeState[key] = (current as Record<string, unknown>)[key];
    afterState[key] = updates[key];
  }

  await logAction({
    role,
    actorEmail: undefined,
    action: 'org.update',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    beforeState,
    afterState,
    ...(body.reason && { reason: body.reason }),
  });

  return c.json({ org: updated });
});

// ── POST /admin/orgs/:id/suspend ─────────────────────── super admin only ───

const suspendSchema = z.object({
  reason: z.string().min(1),
});

adminRoute.post('/orgs/:id/suspend', zValidator('json', suspendSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to suspend organisations' }, 403);
  }
  const db = getDb();
  const orgId = c.req.param('id');
  const { reason } = c.req.valid('json');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);
  if (current.suspendedAt) return c.json({ error: 'Organisation is already suspended' }, 409);

  const now = new Date();
  const [updated] = await db
    .update(orgs)
    .set({ suspendedAt: now, suspendedReason: reason, emergencyStopActive: true, emergencyStopAt: now })
    .where(eq(orgs.id, orgId))
    .returning();

  await logAction({
    role: c.get('adminRole'),
    actorEmail: undefined,
    action: 'org.suspend',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    afterState: { suspendedAt: now, reason },
    reason,
  });

  return c.json({ org: updated });
});

// ── DELETE /admin/orgs/:id/suspend ───────────────────── super admin only ───

adminRoute.delete('/orgs/:id/suspend', async (c) => {
  if (c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to unsuspend organisations' }, 403);
  }
  const db = getDb();
  const orgId = c.req.param('id');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);

  const [updated] = await db
    .update(orgs)
    .set({ suspendedAt: null, suspendedReason: null, emergencyStopActive: false })
    .where(eq(orgs.id, orgId))
    .returning();

  await logAction({
    role: c.get('adminRole'),
    actorEmail: undefined,
    action: 'org.unsuspend',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    beforeState: { suspendedAt: current.suspendedAt, reason: current.suspendedReason },
  });

  return c.json({ org: updated });
});

// ── POST /admin/orgs/:id/trial/extend ────────────────────────── both roles ──

const trialExtendSchema = z.object({
  days: z.number().int().min(1).max(90),
  reason: z.string().min(1),
});

adminRoute.post('/orgs/:id/trial/extend', zValidator('json', trialExtendSchema), async (c) => {
  const db = getDb();
  const orgId = c.req.param('id');
  const { days, reason } = c.req.valid('json');
  const role = c.get('adminRole');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);

  const baseDate = current.trialEndsAt && current.trialEndsAt > new Date() ? current.trialEndsAt : new Date();
  const newTrialEnd = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);

  const [updated] = await db
    .update(orgs)
    .set({ trialEndsAt: newTrialEnd, plan: current.plan === 'paid' ? current.plan : 'trial' })
    .where(eq(orgs.id, orgId))
    .returning();

  await db.insert(trialEvents).values({
    orgId,
    eventType: 'extended',
    daysAdded: days,
    actorRole: role,
    reason,
  });

  await logAction({
    role,
    actorEmail: undefined,
    action: 'trial.extend',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    beforeState: { trialEndsAt: current.trialEndsAt },
    afterState: { trialEndsAt: newTrialEnd, daysAdded: days },
    reason,
  });

  return c.json({ org: updated, newTrialEnd });
});

// ── POST /admin/orgs/:id/trial/reset ─────────────────── super admin only ───

const trialResetSchema = z.object({
  days: z.number().int().min(1).max(90).default(14),
  reason: z.string().min(1),
});

adminRoute.post('/orgs/:id/trial/reset', zValidator('json', trialResetSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to reset trials' }, 403);
  }
  const db = getDb();
  const orgId = c.req.param('id');
  const { days, reason } = c.req.valid('json');
  const role = c.get('adminRole');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);

  const newTrialEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const [updated] = await db
    .update(orgs)
    .set({ trialEndsAt: newTrialEnd, plan: 'trial' })
    .where(eq(orgs.id, orgId))
    .returning();

  await db.insert(trialEvents).values({
    orgId,
    eventType: 'reset',
    daysAdded: days,
    actorRole: role,
    reason,
  });

  await logAction({
    role,
    actorEmail: undefined,
    action: 'trial.reset',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    beforeState: { trialEndsAt: current.trialEndsAt, plan: current.plan },
    afterState: { trialEndsAt: newTrialEnd, plan: 'trial', daysAdded: days },
    reason,
  });

  return c.json({ org: updated, newTrialEnd });
});

// ── GET /admin/orgs/:id/trial ────────────────────────────────── both roles ──

adminRoute.get('/orgs/:id/trial', async (c) => {
  const db = getDb();
  const orgId = c.req.param('id');

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { id: true, name: true, plan: true, trialEndsAt: true },
  });
  if (!org) return c.json({ error: 'Not found' }, 404);

  const events = await db
    .select()
    .from(trialEvents)
    .where(eq(trialEvents.orgId, orgId))
    .orderBy(desc(trialEvents.createdAt))
    .limit(50);

  const now = new Date();
  const daysRemaining = org.trialEndsAt
    ? Math.max(0, Math.ceil((org.trialEndsAt.getTime() - now.getTime()) / 86400000))
    : null;

  return c.json({ org, events, daysRemaining });
});

// ── GET /admin/plan-configs ─────────────────────────────────── both roles ──

adminRoute.get('/plan-configs', async (c) => {
  const db = getDb();
  const configs = await db.select().from(planConfigs);
  return c.json({ configs });
});

// ── PATCH /admin/plan-configs/:plan ────────────────── super admin only ──────

const planConfigPatchSchema = z.object({
  maxChannels: z.number().int().optional(),
  maxSeats: z.number().int().optional(),
  maxSpaces: z.number().int().optional(),
  features: z.array(z.string()).optional(),
  monthlyPriceCents: z.number().int().optional(),
  emailMonthlyCap: z.number().int().min(0).optional(),
});

adminRoute.patch('/plan-configs/:plan', zValidator('json', planConfigPatchSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to edit plan configs' }, 403);
  }
  const db = getDb();
  const body = c.req.valid('json');
  const plan = c.req.param('plan');

  const current = await db.query.planConfigs.findFirst({ where: eq(planConfigs.plan, plan) });
  if (!current) return c.json({ error: 'Plan not found' }, 404);

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (body.maxChannels !== undefined) updates['maxChannels'] = body.maxChannels;
  if (body.maxSeats !== undefined) updates['maxSeats'] = body.maxSeats;
  if (body.maxSpaces !== undefined) updates['maxSpaces'] = body.maxSpaces;
  if (body.features !== undefined) updates['features'] = body.features;
  if (body.monthlyPriceCents !== undefined) updates['monthlyPriceCents'] = body.monthlyPriceCents;
  if (body.emailMonthlyCap !== undefined) updates['emailMonthlyCap'] = body.emailMonthlyCap;

  const [updated] = await db.update(planConfigs).set(updates).where(eq(planConfigs.plan, plan)).returning();

  const beforeState: Record<string, unknown> = {};
  const afterState: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    beforeState[key] = (current as Record<string, unknown>)[key];
    afterState[key] = (body as Record<string, unknown>)[key];
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail: undefined,
    action: 'plan_config.update',
    targetType: 'plan_config',
    targetId: plan,
    targetName: plan,
    beforeState,
    afterState,
  });

  return c.json({ config: updated });
});

// ── GET /admin/users ────────────────────────────────────────── both roles ──

adminRoute.get('/users', async (c) => {
  const db = getDb();
  const email = c.req.query('email');
  const rows = email
    ? await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          orgId: users.orgId,
          orgRole: users.orgRole,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.email, email))
    : await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          orgId: users.orgId,
          orgRole: users.orgRole,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(100);
  return c.json({ users: rows });
});

// ── GET /admin/analytics ─────────────────────────────────────── both roles ──

adminRoute.get('/analytics', async (c) => {
  const db = getDb();

  const [orgStats] = await db
    .select({
      total: count(),
      paid: sql<number>`count(*) filter (where plan != 'trial')`,
      trial: sql<number>`count(*) filter (where plan = 'trial')`,
      suspended: sql<number>`count(*) filter (where suspended_at is not null)`,
      emergency: sql<number>`count(*) filter (where emergency_stop_active = true)`,
    })
    .from(orgs);

  const planCounts = await db.select({ plan: orgs.plan, count: count() }).from(orgs).groupBy(orgs.plan);

  const [userStats] = await db.select({ total: count() }).from(users);

  const recentOrgs = await db
    .select({ id: orgs.id, name: orgs.name, plan: orgs.plan, createdAt: orgs.createdAt })
    .from(orgs)
    .orderBy(desc(orgs.createdAt))
    .limit(5);

  const recentTrialEvents = await db
    .select({
      id: trialEvents.id,
      orgId: trialEvents.orgId,
      eventType: trialEvents.eventType,
      daysAdded: trialEvents.daysAdded,
      actorRole: trialEvents.actorRole,
      reason: trialEvents.reason,
      createdAt: trialEvents.createdAt,
    })
    .from(trialEvents)
    .orderBy(desc(trialEvents.createdAt))
    .limit(10);

  return c.json({
    orgs: {
      total: Number(orgStats?.total ?? 0),
      paid: Number(orgStats?.paid ?? 0),
      trial: Number(orgStats?.trial ?? 0),
      suspended: Number(orgStats?.suspended ?? 0),
      emergencyStop: Number(orgStats?.emergency ?? 0),
      byPlan: planCounts.map((r) => ({ plan: r.plan, count: Number(r.count) })),
    },
    users: { total: Number(userStats?.total ?? 0) },
    recentOrgs,
    recentTrialActivity: recentTrialEvents,
  });
});

// ── GET /admin/audit-log ─────────────────────────────────────── both roles ──

adminRoute.get('/audit-log', async (c) => {
  const db = getDb();
  const limitRaw = Number(c.req.query('limit') ?? '50');
  const limit = Math.min(Math.max(1, limitRaw), 200);
  const targetId = c.req.query('targetId');
  const action = c.req.query('action');

  let query = db.select().from(adminAuditLog).$dynamic();

  if (targetId) {
    query = query.where(eq(adminAuditLog.targetId, targetId));
  }

  const entries = await query.orderBy(desc(adminAuditLog.createdAt)).limit(limit);
  const filtered = action ? entries.filter((e) => e.action.startsWith(action)) : entries;

  return c.json({ entries: filtered, total: filtered.length });
});

// ── Trial pause / resume ─────────────────────────────────── super admin only ──

const trialPauseSchema = z.object({ reason: z.string().min(1) });

adminRoute.post('/orgs/:id/trial/pause', zValidator('json', trialPauseSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const { reason } = c.req.valid('json');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);
  if (current.trialPausedAt) return c.json({ error: 'Trial is already paused' }, 409);

  const now = new Date();
  const [updated] = await db
    .update(orgs)
    .set({ trialPausedAt: now, trialPausedReason: reason })
    .where(eq(orgs.id, orgId))
    .returning();

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'trial.pause',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    afterState: { trialPausedAt: now, reason },
    reason,
  });

  return c.json({ org: updated });
});

adminRoute.post('/orgs/:id/trial/resume', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);
  if (!current.trialPausedAt) return c.json({ error: 'Trial is not paused' }, 409);

  const [updated] = await db
    .update(orgs)
    .set({ trialPausedAt: null, trialPausedReason: null })
    .where(eq(orgs.id, orgId))
    .returning();

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'trial.resume',
    targetType: 'org',
    targetId: orgId,
    targetName: current.name,
    beforeState: { trialPausedAt: current.trialPausedAt, reason: current.trialPausedReason },
  });

  return c.json({ org: updated });
});

// ── Feature flags ─────────────────────────────────────────────── both roles ──

adminRoute.get('/feature-flags', async (c) => {
  const db = getDb();
  const rows = await db.select().from(featureFlags).orderBy(featureFlags.flag, featureFlags.tier);
  const flagNames = [...new Set(rows.map((r) => r.flag))];
  const tiers = [...new Set(rows.map((r) => r.tier))];
  const flags: Record<string, Record<string, boolean>> = {};
  for (const row of rows) {
    if (!flags[row.flag]) flags[row.flag] = {};
    flags[row.flag]![row.tier] = row.enabled;
  }
  return c.json({ flags, tiers, flagNames });
});

const flagPutBodySchema = z.object({
  flag: z.string().min(1),
  tier: z.string().min(1),
  enabled: z.boolean(),
  reason: z.string().optional(),
});

adminRoute.put('/feature-flags', zValidator('json', flagPutBodySchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const { flag, tier, enabled, reason } = c.req.valid('json');
  const actorEmail = getActorEmail(c);

  const current = await db.query.featureFlags.findFirst({
    where: and(eq(featureFlags.flag, flag), eq(featureFlags.tier, tier)),
  });
  if (!current) return c.json({ error: 'Flag/tier not found' }, 404);

  const now = new Date();
  const [updated] = await db
    .update(featureFlags)
    .set({ enabled, updatedBy: actorEmail ?? c.get('adminRole'), updatedAt: now })
    .where(and(eq(featureFlags.flag, flag), eq(featureFlags.tier, tier)))
    .returning();

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'feature_flag.update',
    targetType: 'feature_flag',
    targetId: `${flag}:${tier}`,
    beforeState: { enabled: current.enabled },
    afterState: { enabled },
    ...(reason && { reason }),
  });

  return c.json({ flag: updated });
});

const flagPatchSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().min(1),
});

adminRoute.patch('/feature-flags/:flag/:tier', zValidator('json', flagPatchSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const { flag, tier } = c.req.param();
  const { enabled, reason } = c.req.valid('json');
  const actorEmail = getActorEmail(c);

  const current = await db.query.featureFlags.findFirst({
    where: and(eq(featureFlags.flag, flag), eq(featureFlags.tier, tier)),
  });
  if (!current) return c.json({ error: 'Flag/tier not found' }, 404);

  const now = new Date();
  const [updated] = await db
    .update(featureFlags)
    .set({ enabled, updatedBy: actorEmail ?? c.get('adminRole'), updatedAt: now })
    .where(and(eq(featureFlags.flag, flag), eq(featureFlags.tier, tier)))
    .returning();

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'feature_flag.update',
    targetType: 'feature_flag',
    targetId: `${flag}:${tier}`,
    beforeState: { enabled: current.enabled },
    afterState: { enabled },
    reason,
  });

  return c.json({ flag: updated });
});

// ── Per-org feature overrides ──────────────────────────────── super admin only ──

adminRoute.get('/orgs/:id/feature-flags', async (c) => {
  const db = getDb();
  const orgId = c.req.param('id');
  const global = await db.select().from(featureFlags).orderBy(featureFlags.flag);
  const overrides = await db.select().from(orgFeatureOverrides).where(eq(orgFeatureOverrides.orgId, orgId));

  const overrideMap = new Map(overrides.map((o) => [o.flag, o]));
  const merged = global.map((f) => ({
    ...f,
    override: overrideMap.get(f.flag) ?? null,
    effectiveEnabled: overrideMap.has(f.flag) ? overrideMap.get(f.flag)!.enabled : f.enabled,
  }));

  return c.json({ flags: merged, overrides });
});

const orgFlagPostSchema = z.object({
  flag: z.string().min(1),
  enabled: z.boolean(),
  reason: z.string().min(1),
  expiresAt: z.string().datetime().optional(),
});

adminRoute.post('/orgs/:id/feature-flags', zValidator('json', orgFlagPostSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const body = c.req.valid('json');
  const actorEmail = getActorEmail(c) ?? c.get('adminRole');

  const existing = await db.query.orgFeatureOverrides.findFirst({
    where: and(eq(orgFeatureOverrides.orgId, orgId), eq(orgFeatureOverrides.flag, body.flag)),
  });

  const values = {
    orgId,
    flag: body.flag,
    enabled: body.enabled,
    reason: body.reason,
    actorEmail,
    ...(body.expiresAt && { expiresAt: new Date(body.expiresAt) }),
  };

  let override;
  if (existing) {
    const [updated] = await db
      .update(orgFeatureOverrides)
      .set(values)
      .where(eq(orgFeatureOverrides.id, existing.id))
      .returning();
    override = updated;
  } else {
    const [inserted] = await db.insert(orgFeatureOverrides).values(values).returning();
    override = inserted;
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'org_feature_override.set',
    targetType: 'org',
    targetId: orgId,
    afterState: { flag: body.flag, enabled: body.enabled, reason: body.reason },
    reason: body.reason,
  });

  return c.json({ override });
});

const orgFlagOverrideSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().min(1),
  expiresAt: z.string().datetime().optional(),
});

adminRoute.put('/orgs/:id/feature-flags/:flag', zValidator('json', orgFlagOverrideSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const flag = c.req.param('flag');
  const body = c.req.valid('json');
  const actorEmail = getActorEmail(c) ?? c.get('adminRole');

  const existing = await db.query.orgFeatureOverrides.findFirst({
    where: and(eq(orgFeatureOverrides.orgId, orgId), eq(orgFeatureOverrides.flag, flag)),
  });

  const values = {
    orgId,
    flag,
    enabled: body.enabled,
    reason: body.reason,
    actorEmail,
    ...(body.expiresAt && { expiresAt: new Date(body.expiresAt) }),
  };

  if (existing) {
    await db.update(orgFeatureOverrides).set(values).where(eq(orgFeatureOverrides.id, existing.id));
  } else {
    await db.insert(orgFeatureOverrides).values(values);
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'org_feature_override.set',
    targetType: 'org',
    targetId: orgId,
    afterState: { flag, enabled: body.enabled, reason: body.reason },
    reason: body.reason,
  });

  return c.json({ ok: true });
});

adminRoute.delete('/orgs/:id/feature-flags/:flag', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const flag = c.req.param('flag');

  await db
    .delete(orgFeatureOverrides)
    .where(and(eq(orgFeatureOverrides.orgId, orgId), eq(orgFeatureOverrides.flag, flag)));

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'org_feature_override.remove',
    targetType: 'org',
    targetId: orgId,
    afterState: { flag, removed: true },
  });

  return c.json({ ok: true });
});

// ── Org override history ──────────────────────────────────────── both roles ──

adminRoute.get('/orgs/:id/overrides', async (c) => {
  const db = getDb();
  const orgId = c.req.param('id');
  const rows = await db
    .select()
    .from(orgOverrideHistory)
    .where(eq(orgOverrideHistory.orgId, orgId))
    .orderBy(desc(orgOverrideHistory.createdAt))
    .limit(100);
  return c.json({ history: rows });
});

// ── Billing actions ───────────────────────────────────────── super admin only ──

const addCreditsSchema = z.object({
  amountCents: z.number().int().positive(),
  reason: z.string().min(1),
});

adminRoute.post('/orgs/:id/billing/add-credits', zValidator('json', addCreditsSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const { amountCents, reason } = c.req.valid('json');

  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json({ error: 'Not found' }, 404);
  if (!org.stripeCustomerId) return c.json({ error: 'No Stripe customer on file' }, 422);

  // Stripe credit balance adjustment — fire-and-forget if no stripe key configured
  const stripeKey = process.env['STRIPE_SECRET_KEY'];
  if (stripeKey) {
    try {
      const { default: Stripe } = await import('stripe');
      const stripe = new Stripe(stripeKey);
      await stripe.customers.createBalanceTransaction(org.stripeCustomerId, {
        amount: -amountCents,
        currency: 'usd',
        description: `Admin credit: ${reason}`,
      });
    } catch (err) {
      return c.json({ error: `Stripe error: ${err instanceof Error ? err.message : 'unknown'}` }, 502);
    }
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'billing.add_credits',
    targetType: 'org',
    targetId: orgId,
    targetName: org.name,
    afterState: { amountCents },
    reason,
  });

  return c.json({ ok: true, amountCents });
});

const waiveOveragesSchema = z.object({ reason: z.string().min(1) });

adminRoute.post('/orgs/:id/billing/waive-overages', zValidator('json', waiveOveragesSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const { reason } = c.req.valid('json');

  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json({ error: 'Not found' }, 404);

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'billing.waive_overages',
    targetType: 'org',
    targetId: orgId,
    targetName: org.name,
    afterState: { waived: true },
    reason,
  });

  return c.json({ ok: true });
});

// ── Org deletion ──────────────────────────────────────────── super admin only ──
// Queues a dual-approval request. The org is not deleted until approved.

const orgDeleteSchema = z.object({ reason: z.string().min(1) });

adminRoute.post('/orgs/:id/delete', zValidator('json', orgDeleteSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const { reason } = c.req.valid('json');
  const actorEmail = getActorEmail(c) ?? 'superadmin';

  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json({ error: 'Not found' }, 404);
  if (org.deleting) return c.json({ error: 'Deletion already queued for this org' }, 409);

  const approvalHours = parseInt(process.env['ADMIN_APPROVAL_EXPIRY_HOURS'] ?? '1', 10);
  const expiresAt = new Date(Date.now() + approvalHours * 60 * 60 * 1000);

  const inserted = await db
    .insert(adminApprovalQueue)
    .values({
      requestedBy: actorEmail,
      actionType: 'org.delete',
      actionPayload: { orgId, orgName: org.name },
      reason,
      orgId,
      orgName: org.name,
      expiresAt,
    })
    .returning();

  const entry = inserted[0];
  if (!entry) return c.json({ error: 'Failed to create approval entry' }, 500);

  await db.update(orgs).set({ deleting: true, deletingAt: new Date() }).where(eq(orgs.id, orgId));

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'org.delete_queued',
    targetType: 'org',
    targetId: orgId,
    targetName: org.name,
    reason,
  });

  return c.json({ queued: true, approvalId: entry.id, expiresAt });
});

// ── Impersonation ──────────────────────────────────────────── super admin only ──

const impersonateSchema = z.object({
  userId: z.string().uuid().optional(),
  reason: z.string().min(1),
});

adminRoute.post('/orgs/:id/impersonate', zValidator('json', impersonateSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const { userId, reason } = c.req.valid('json');
  const adminEmail = getActorEmail(c) ?? 'superadmin';

  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json({ error: 'Org not found' }, 404);

  let targetUserId = userId;
  if (!targetUserId) {
    const owner = await db.query.users.findFirst({
      where: and(eq(users.orgId, orgId), eq(users.orgRole, 'org_owner')),
    });
    if (!owner) {
      const anyMember = await db.query.users.findFirst({ where: eq(users.orgId, orgId) });
      if (!anyMember) return c.json({ error: 'No members in org to impersonate' }, 404);
      targetUserId = anyMember.id;
    } else {
      targetUserId = owner.id;
    }
  }

  const user = await db.query.users.findFirst({ where: eq(users.id, targetUserId) });
  if (!user || user.orgId !== orgId) return c.json({ error: 'User not in org' }, 404);

  const token = randomBytes(32).toString('hex');
  const impersonationMinutes = parseInt(process.env['ADMIN_IMPERSONATION_MINUTES'] ?? '30', 10);
  const expiresAt = new Date(Date.now() + impersonationMinutes * 60 * 1000);

  await db.insert(adminImpersonationSessions).values({
    token,
    adminEmail,
    orgId,
    targetUserId,
    reason,
    expiresAt,
  });

  await logAction({
    role: c.get('adminRole'),
    actorEmail: adminEmail,
    action: 'org.impersonate',
    targetType: 'user',
    targetId: targetUserId,
    targetName: user.email,
    afterState: { orgId, reason, expiresAt },
    reason,
  });

  const appUrl = webAppUrl('http://localhost:3000');
  const url = `${appUrl}/impersonate?token=${token}`;
  return c.json({ token, expiresAt, url, impersonateUrl: url });
});

adminRoute.delete('/impersonation/:token', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const token = c.req.param('token');

  await db
    .update(adminImpersonationSessions)
    .set({ endedAt: new Date() })
    .where(eq(adminImpersonationSessions.token, token));

  return c.json({ ok: true });
});

// ── Approval queue ────────────────────────────────────────── super admin only ──

adminRoute.get('/approval-queue', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const status = c.req.query('status');

  let query = db.select().from(adminApprovalQueue).$dynamic();

  if (status) {
    query = query.where(eq(adminApprovalQueue.status, status));
  }

  const entries = await query.orderBy(desc(adminApprovalQueue.createdAt)).limit(100);

  return c.json({ entries });
});

const approvalReviewSchema = z.object({ reason: z.string().min(1) });

adminRoute.post('/approval-queue/:id/approve', zValidator('json', approvalReviewSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const entryId = c.req.param('id');
  const { reason } = c.req.valid('json');
  const reviewerEmail = getActorEmail(c) ?? 'superadmin';

  const entry = await db.query.adminApprovalQueue.findFirst({ where: eq(adminApprovalQueue.id, entryId) });
  if (!entry) return c.json({ error: 'Not found' }, 404);
  if (entry.status !== 'pending') return c.json({ error: 'Entry is not pending' }, 409);
  if (entry.requestedBy === reviewerEmail) return c.json({ error: 'Cannot approve your own request' }, 403);
  if (entry.expiresAt < new Date()) return c.json({ error: 'Request has expired' }, 410);

  const now = new Date();
  await db
    .update(adminApprovalQueue)
    .set({ status: 'approved', reviewedBy: reviewerEmail, reviewedAt: now, reviewReason: reason })
    .where(eq(adminApprovalQueue.id, entryId));

  // Execute the approved action
  if (entry.actionType === 'org.delete' && entry.orgId) {
    await db.delete(orgs).where(eq(orgs.id, entry.orgId));
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail: reviewerEmail,
    action: `approval.approved:${entry.actionType}`,
    targetType: 'approval_queue',
    targetId: entryId,
    afterState: { approved: true, reviewedBy: reviewerEmail },
    reason,
  });

  return c.json({ ok: true, status: 'approved' });
});

adminRoute.post('/approval-queue/:id/reject', zValidator('json', approvalReviewSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const entryId = c.req.param('id');
  const { reason } = c.req.valid('json');
  const reviewerEmail = getActorEmail(c) ?? 'superadmin';

  const entry = await db.query.adminApprovalQueue.findFirst({ where: eq(adminApprovalQueue.id, entryId) });
  if (!entry) return c.json({ error: 'Not found' }, 404);
  if (entry.status !== 'pending') return c.json({ error: 'Entry is not pending' }, 409);

  const now = new Date();
  await db
    .update(adminApprovalQueue)
    .set({ status: 'rejected', reviewedBy: reviewerEmail, reviewedAt: now, reviewReason: reason })
    .where(eq(adminApprovalQueue.id, entryId));

  // Unmark deleting if this was an org delete request
  if (entry.actionType === 'org.delete' && entry.orgId) {
    await db.update(orgs).set({ deleting: false, deletingAt: null }).where(eq(orgs.id, entry.orgId));
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail: reviewerEmail,
    action: `approval.rejected:${entry.actionType}`,
    targetType: 'approval_queue',
    targetId: entryId,
    afterState: { rejected: true, reviewedBy: reviewerEmail },
    reason,
  });

  return c.json({ ok: true, status: 'rejected' });
});

// ── Admin users ───────────────────────────────────────────── super admin only ──

adminRoute.get('/admin-users', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const rows = await db
    .select({
      id: adminUsers.id,
      email: adminUsers.email,
      name: adminUsers.name,
      role: adminUsers.role,
      lastLoginAt: adminUsers.lastLoginAt,
      createdAt: adminUsers.createdAt,
      deactivatedAt: adminUsers.deactivatedAt,
      invitePending: sql<boolean>`(${adminUsers.inviteToken} IS NOT NULL)`,
    })
    .from(adminUsers)
    .where(isNull(adminUsers.deactivatedAt))
    .orderBy(desc(adminUsers.createdAt));

  return c.json({ users: rows });
});

const adminUserCreateSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum(['super_admin', 'support', 'growth']),
});

adminRoute.post('/admin-users', zValidator('json', adminUserCreateSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const body = c.req.valid('json');

  const existing = await db.query.adminUsers.findFirst({ where: eq(adminUsers.email, body.email) });
  if (existing) return c.json({ error: 'Email already exists' }, 409);

  // Generate a 48-char URL-safe invite token (expires in 72 hours)
  const inviteToken = randomBytes(36).toString('base64url');
  const inviteExpiresAt = new Date(Date.now() + 72 * 3600 * 1000);

  const insertedUser = await db
    .insert(adminUsers)
    .values({
      email: body.email,
      name: body.name,
      role: body.role,
      inviteToken,
      inviteExpiresAt,
    })
    .returning({ id: adminUsers.id, email: adminUsers.email, name: adminUsers.name, role: adminUsers.role });

  const created = insertedUser[0];
  if (!created) return c.json({ error: 'Insert failed' }, 500);

  // Send invite email
  const appUrl = (process.env['ADMIN_APP_URL'] ?? process.env['APP_URL'] ?? '').replace(/\/$/, '');
  const setupUrl = `${appUrl}/setup?token=${inviteToken}`;
  try {
    const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);
    const roleLabel = body.role.replace(/_/g, ' ');
    await sendEmail({
      to: body.email,
      subject: `You've been invited to ${an} Admin`,
      html: wrapEmail({
        appName: `${an} Admin`,
        ...(logo && { logoUrl: logo }),
        heading: `You're invited to ${an} Admin`,
        body: `
<p style="margin:0 0 16px;">Hi ${body.name},</p>
<p style="margin:0 0 20px;">You've been invited to join the ${an} Admin panel as <strong>${roleLabel}</strong>.</p>
<p style="margin:0;font-size:13px;color:#6B6560;">This link expires in 72 hours. If you weren't expecting this, you can safely ignore it.</p>`,
        cta: { label: 'Set up your account →', url: setupUrl },
        footerText: `You received this invite to the ${an} Admin panel.`,
      }),
      text: `You've been invited to ${an} Admin as ${roleLabel}.\n\nSet up your account: ${setupUrl}\n\nThis link expires in 72 hours.`,
      fromName: `${an} Admin`,
    });
  } catch (err) {
    console.error('[admin-invite] Failed to send invite email:', err);
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'admin_user.invite',
    targetType: 'admin_user',
    targetId: created.id,
    targetName: created.email,
    afterState: { role: body.role },
  });

  return c.json({ adminUser: created }, 201);
});

const adminUserPatchSchema = z.object({
  role: z.enum(['super_admin', 'support', 'growth']).optional(),
  name: z.string().min(1).optional(),
  deactivate: z.boolean().optional(),
});

adminRoute.patch('/admin-users/:id', zValidator('json', adminUserPatchSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const existing = await db.query.adminUsers.findFirst({ where: eq(adminUsers.id, id) });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const updates: Record<string, unknown> = {};
  if (body.role !== undefined) updates['role'] = body.role;
  if (body.name !== undefined) updates['name'] = body.name;
  if (body.deactivate === true) updates['deactivatedAt'] = new Date();
  if (Object.keys(updates).length === 0) return c.json({ error: 'No fields to update' }, 400);

  const [updated] = await db.update(adminUsers).set(updates).where(eq(adminUsers.id, id)).returning({
    id: adminUsers.id,
    email: adminUsers.email,
    name: adminUsers.name,
    role: adminUsers.role,
    lastLoginAt: adminUsers.lastLoginAt,
    createdAt: adminUsers.createdAt,
    deactivatedAt: adminUsers.deactivatedAt,
  });

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'admin_user.update',
    targetType: 'admin_user',
    targetId: id,
    targetName: existing.email,
    beforeState: { role: existing.role, name: existing.name },
    afterState: updates,
  });

  return c.json({ adminUser: updated });
});

adminRoute.post('/admin-users/:id/resend-invite', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const id = c.req.param('id');
  const user = await db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.id, id), isNull(adminUsers.deactivatedAt)),
    columns: { id: true, email: true, name: true, role: true, passwordHash: true },
  });
  if (!user) return c.json({ error: 'Not found' }, 404);
  if (user.passwordHash) return c.json({ error: 'Account is already active — no invite to resend' }, 409);

  const inviteToken = randomBytes(36).toString('base64url');
  const inviteExpiresAt = new Date(Date.now() + 72 * 3600 * 1000);
  await db.update(adminUsers).set({ inviteToken, inviteExpiresAt }).where(eq(adminUsers.id, id));

  const appUrl = (process.env['ADMIN_APP_URL'] ?? process.env['APP_URL'] ?? '').replace(/\/$/, '');
  const setupUrl = `${appUrl}/setup?token=${inviteToken}`;
  try {
    const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);
    const roleLabel = user.role.replace(/_/g, ' ');
    await sendEmail({
      to: user.email,
      subject: `Your ${an} Admin invite has been resent`,
      html: wrapEmail({
        appName: `${an} Admin`,
        ...(logo && { logoUrl: logo }),
        heading: `Your invite has been resent`,
        body: `
<p style="margin:0 0 16px;">Hi ${user.name},</p>
<p style="margin:0 0 20px;">Your invitation to join the ${an} Admin panel as <strong>${roleLabel}</strong> has been resent with a fresh link.</p>
<p style="margin:0;font-size:13px;color:#6B6560;">This link expires in 72 hours.</p>`,
        cta: { label: 'Set up your account →', url: setupUrl },
        footerText: `You received this invite to the ${an} Admin panel.`,
      }),
      text: `Your ${an} Admin invite has been resent.\n\nSet up your account: ${setupUrl}\n\nExpires in 72 hours.`,
      fromName: `${an} Admin`,
    });
  } catch (err) {
    console.error('[admin-invite] Failed to resend invite email:', err);
  }

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'admin_user.resend_invite',
    targetType: 'admin_user',
    targetId: id,
    targetName: user.email,
  });
  return c.json({ ok: true });
});

adminRoute.delete('/admin-users/:id', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const id = c.req.param('id');

  const existing = await db.query.adminUsers.findFirst({ where: eq(adminUsers.id, id) });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await db.update(adminUsers).set({ deactivatedAt: new Date() }).where(eq(adminUsers.id, id));

  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'admin_user.deactivate',
    targetType: 'admin_user',
    targetId: id,
    targetName: existing.email,
  });

  return c.json({ ok: true });
});

// ── Admin sessions — view + revoke (super admin only) ────────────────────────

adminRoute.get('/sessions', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const now = new Date();
  const rows = await db
    .select({
      id: adminSessions.id,
      jti: adminSessions.jti,
      email: adminSessions.email,
      role: adminSessions.role,
      issuedAt: adminSessions.issuedAt,
      expiresAt: adminSessions.expiresAt,
      lastSeenAt: adminSessions.lastSeenAt,
      userAgent: adminSessions.userAgent,
      revokedAt: adminSessions.revokedAt,
    })
    .from(adminSessions)
    .where(gte(adminSessions.expiresAt, now))
    .orderBy(desc(adminSessions.issuedAt))
    .limit(100);
  return c.json({ sessions: rows });
});

adminRoute.post('/sessions/:id/revoke', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const id = c.req.param('id');
  const session = await db.query.adminSessions.findFirst({ where: eq(adminSessions.id, id) });
  if (!session) return c.json({ error: 'Session not found' }, 404);
  await db.update(adminSessions).set({ revokedAt: new Date() }).where(eq(adminSessions.id, id));
  await logAction({
    role: c.get('adminRole'),
    actorEmail: getActorEmail(c),
    action: 'admin_session.revoke',
    targetType: 'admin_session',
    targetId: id,
    targetName: session.email,
  });
  return c.json({ ok: true });
});

// ─── SYSTEM SETTINGS ─────────────────────────────────────────────────────────

adminRoute.get('/system-settings', async (c) => {
  const db = getDb();
  const rows = await db.query.systemSettings.findMany({ orderBy: (t, { asc }) => [asc(t.key)] });
  return c.json({ settings: rows });
});

const systemSettingPatchSchema = z.object({
  value: z.string().min(1),
});

adminRoute.patch('/system-settings/:key', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin required' }, 403);
  const db = getDb();
  const key = c.req.param('key');

  const existing = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, key) });
  if (!existing) return c.json({ error: 'Unknown setting key' }, 404);

  let body: z.infer<typeof systemSettingPatchSchema>;
  try {
    body = systemSettingPatchSchema.parse(await c.req.json());
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  const actorEmail = getActorEmail(c) ?? 'superadmin';
  await db
    .update(systemSettings)
    .set({ value: body.value, updatedBy: actorEmail, updatedAt: new Date() })
    .where(eq(systemSettings.key, key));

  if (key === 'app_name') invalidateAppNameCache();
  if (key === 'logo_url') invalidateLogoUrlCache();

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'system_setting.update',
    targetType: 'system_setting',
    targetId: key,
    targetName: key,
    afterState: { key, value: body.value },
  });

  return c.json({ ok: true, key, value: body.value });
});

// ── Moderation signals ────────────────────────────────────────────────────────

// GET /admin/moderation/signals — suppression events + per-org volume signals
adminRoute.get('/moderation/signals', async (c) => {
  const db = getDb();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // Recent STOP/bounce/unsubscribe events
  const suppressionEvents = await db
    .select({
      id: blockList.id,
      orgId: blockList.orgId,
      identifier: blockList.identifier,
      platform: blockList.platform,
      reason: blockList.reason,
      createdAt: blockList.createdAt,
    })
    .from(blockList)
    .where(gte(blockList.createdAt, since))
    .orderBy(desc(blockList.createdAt))
    .limit(200);

  // Per-org delivery counts last 24h vs last 30-day average (for volume anomaly flags)
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const last24h = await db
    .select({ orgId: announcementsTable.orgId, total: count() })
    .from(deliveryLog)
    .innerJoin(announcementsTable, eq(deliveryLog.announcementId, announcementsTable.id))
    .where(gte(deliveryLog.sentAt, oneDayAgo))
    .groupBy(announcementsTable.orgId);

  const last30d = await db
    .select({ orgId: announcementsTable.orgId, total: count() })
    .from(deliveryLog)
    .innerJoin(announcementsTable, eq(deliveryLog.announcementId, announcementsTable.id))
    .where(gte(deliveryLog.sentAt, thirtyDaysAgo))
    .groupBy(announcementsTable.orgId);

  const avgByOrg = new Map(last30d.map((r) => [r.orgId, r.total / 30]));

  const volumeFlags = last24h
    .map((r) => ({
      orgId: r.orgId,
      last24hDeliveries: r.total,
      dailyAvg: Math.round(avgByOrg.get(r.orgId) ?? 0),
      anomaly: r.total > (avgByOrg.get(r.orgId) ?? 0) * 3 && (avgByOrg.get(r.orgId) ?? 0) > 0,
    }))
    .filter((r) => r.anomaly);

  return c.json({ suppressionEvents, volumeFlags });
});

// DELETE /admin/moderation/suppression/:id — remove a suppression entry
adminRoute.delete('/moderation/suppression/:id', async (c) => {
  const db = getDb();
  const id = c.req.param('id');
  const deleted = await db.delete(blockList).where(eq(blockList.id, id)).returning();
  if (!deleted.length) return c.json({ error: 'Not found' }, 404);
  return c.json({ removed: true });
});
