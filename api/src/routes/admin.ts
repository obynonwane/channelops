import { Hono } from 'hono';
import { adminManagedBotsRoute } from './admin-managed-bots.js';
import { creditSettingsRoute } from './admin-credit-settings.js';
import { deliverabilitySettingsRoute } from './admin-deliverability-settings.js';
import { adminWhatsappLinkedRoute } from './admin-whatsapp-linked.js';
import { deliverabilityRoute } from './admin-deliverability.js';
import { emailProvidersRoute } from './admin-email-providers.js';
import { paymentProvidersRoute } from './admin-payment-providers.js';
import { ACTIVE_EMAIL_PROVIDER_KEY } from '../services/email-provider-setting.js';
import { PROVIDER_SETTING_KEYS } from '../services/payment-providers.js';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { randomBytes, createHmac, timingSafeEqual } from 'crypto';
import { getDb } from '../database.js';
import { BAD_CURSOR_MESSAGE, pageQuery, searchQuery } from '../lib/paging.js';
import {
  staffApprovalsPage,
  staffAuditPage,
  staffOrgMembersPage,
  staffOrgsPage,
  staffOverrideHistoryPage,
  staffUsersPage,
} from '../services/staff-lists.js';
import { sendEmail } from '../services/mailer.js';
import {
  activateAdminAccount,
  anyActiveAdminExists,
  appendAdminAudit,
  createAdminInvite,
  createAdminSession,
  deactivateAdminUser,
  findActiveAdminByEmail,
  findActiveAdminById,
  findActiveAdminByInviteToken,
  findActiveAdminByResetToken,
  findActiveAdminForReset,
  findAdminByEmail,
  findAdminById,
  findAdminByInviteToken,
  findAdminByResetToken,
  findAdminSessionByJti,
  getAdminSession,
  listActiveAdminUsers,
  listAdminAuditOptions,
  listLiveAdminSessions,
  recordAdminLogin,
  revokeAdminSession,
  revokeAdminSessionByJti,
  saveAdminInviteToken,
  saveAdminResetToken,
  setAdminPasswordFromReset,
  touchAdminSessionByJti,
  updateAdminUser,
} from '../repositories/admin/admin-accounts.js';
import {
  getOrgForStaff,
  getOrgTrialSummary,
  getPlatformStatsForStaff,
  countOrgMembersForStaff,
  listTrialEventsForOrg,
  recordTrialEvent,
  updateOrgForStaff,
} from '../repositories/admin/orgs.js';
import {
  deleteOrgFeatureOverride,
  getFeatureFlag,
  listFeatureFlags,
  listOrgFeatureOverrides,
  setFeatureFlag,
  upsertOrgFeatureOverride,
} from '../repositories/admin/feature-flags.js';
import {
  countDeliveriesByOrgSince,
  deleteSuppression,
  endImpersonation,
  findAnyOrgMember,
  findOrgOwner,
  getApprovalEntry,
  getSystemSettingRow,
  getUserForStaff,
  listRecentSuppressions,
  listSystemSettings,
  markOrgDeleting,
  queueOrgDeletion,
  reviewApprovalEntry,
  startImpersonation,
  updateSystemSettingValue,
} from '../repositories/admin/staff-actions.js';
import { purgeOrgAndAllData } from '../repositories/admin/org-purge.js';
import {
  invalidateAppNameCache,
  invalidateLogoUrlCache,
  getAppName,
  getLogoUrl,
} from '../repositories/system-settings.js';
import { esc, wrapEmail } from '../services/email-templates.js';
import { webAppUrl } from '../lib/web-url.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };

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

function verifyAdminToken(token: string): {
  userId: string;
  email: string;
  role: 'admin' | 'superadmin' | 'growth';
  bootstrap: boolean;
  issuedAt: number;
  jti: string | undefined;
} | null {
  type P = { role?: string; userId?: string; email?: string; bootstrap?: boolean; iat?: number; jti?: string };
  const payload = verifyToken<P>(token);
  if (!payload) return null;
  const role = payload.role;
  if (role !== 'admin' && role !== 'superadmin' && role !== 'growth') return null;
  return {
    userId: payload.userId ?? '',
    email: payload.email ?? '',
    role,
    bootstrap: payload.bootstrap === true,
    issuedAt: typeof payload.iat === 'number' ? payload.iat : 0,
    jti: typeof payload.jti === 'string' ? payload.jti : undefined,
  };
}

const FIRST_RUN_TOKEN_MAX_AGE_MS = 60 * 60 * 1000;

/** A verified token for a staff member who may still act: null when the signature is bad, the first-run sign-in has ended or the session was revoked. */
export async function verifyAdminSession(token: string): Promise<ReturnType<typeof verifyAdminToken>> {
  const result = await checkAdminSession(token);
  return result.ok ? result.payload : null;
}

const REFUSAL_MESSAGES = {
  invalid: 'Unauthorized',
  'first-run-ended': 'The first-run sign-in has ended. Sign in with your email.',
  revoked: 'Session has been revoked',
} as const;

type SessionCheck =
  | { ok: true; payload: NonNullable<ReturnType<typeof verifyAdminToken>> }
  | { ok: false; reason: 'invalid' | 'first-run-ended' | 'revoked' };

async function checkAdminSession(token: string): Promise<SessionCheck> {
  const payload = verifyAdminToken(token);
  if (!payload) return { ok: false, reason: 'invalid' };
  if (await firstRunTokenEnded(payload)) return { ok: false, reason: 'first-run-ended' };
  const { jti } = payload;
  if (jti) {
    try {
      const session = await findAdminSessionByJti(getDb(), jti);
      if (session?.revokedAt) return { ok: false, reason: 'revoked' };
      if (session?.id) touchAdminSessionByJti(getDb(), jti).catch(() => {});
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  }
  return { ok: true, payload };
}

/** The first-run sign-in has no named owner and cannot be revoked, so it ends when an admin has a password and after one hour. */
async function firstRunTokenEnded(token: { bootstrap: boolean; issuedAt: number }): Promise<boolean> {
  if (!token.bootstrap) return false;
  if (Date.now() - token.issuedAt > FIRST_RUN_TOKEN_MAX_AGE_MS) return true;
  return anyActiveAdminExists(getDb());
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
  const user = await findActiveAdminByEmail(db, body.email.trim().toLowerCase());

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
<p style="margin:0 0 16px;">Hi ${esc(user.name)},</p>
<p style="margin:0 0 16px;">Your admin verification code is:</p>
<p style="margin:0 0 20px;font-size:36px;font-weight:700;letter-spacing:10px;color:#141A33;text-align:center;">${otp}</p>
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
  await recordAdminLogin(db, payload.userId);

  // Record session for revocation support
  type TokenPayload = { jti?: string; exp?: number };
  const tokenPayload = verifyToken<TokenPayload>(token);
  if (tokenPayload?.jti) {
    await createAdminSession(db, {
      jti: tokenPayload.jti,
      userId: payload.userId,
      email: payload.email ?? '',
      role: role,
      expiresAt: new Date(tokenPayload.exp ?? Date.now() + sessionHours * 3600 * 1000),
    }).catch(() => {});
  }

  return c.json({ token, role, email: payload.email ?? '', name: payload.name ?? '' });
}

// ── Public: GET /admin/auth/status ───────────────────────────────────────────
// Returns whether the system is in bootstrap mode: no admin has set a password yet (a pending invite does not count).
// Bootstrap mode is the only time shared env-var passwords are accepted at login.

export async function handleAdminAuthStatus(c: Context) {
  const db = getDb();
  const anyAdmin = await anyActiveAdminExists(db);
  return c.json({ bootstrapOnly: !anyAdmin });
}

// ── Public: GET /admin/auth/setup?token=... ───────────────────────────────────
// Returns the invitee's name + email so the setup page can greet them.

export async function handleAdminAuthSetupGet(c: Context) {
  const token = c.req.query('token');
  if (!token) return c.json({ error: 'Token required' }, 400);

  const db = getDb();
  const user = await findAdminByInviteToken(db, token);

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
  const user = await findActiveAdminByInviteToken(db, body.token);

  if (!user) return c.json({ error: 'Invalid or expired invite link' }, 404);
  if (user.passwordHash) return c.json({ error: 'Account already set up. Sign in instead.' }, 409);
  if (user.inviteExpiresAt && new Date() > user.inviteExpiresAt) {
    return c.json({ error: 'Invite link has expired. Ask a Super Admin to resend your invite.' }, 410);
  }

  const bcrypt = await import('bcryptjs');
  const passwordHash = await bcrypt.hash(body.password, 12);

  await activateAdminAccount(db, user.id, passwordHash);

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
  const user = await findActiveAdminForReset(db, email);

  if (!user || !user.passwordHash) return c.json({ ok: true }); // no account or invite not accepted

  const resetToken = randomBytes(36).toString('base64url');
  const resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await saveAdminResetToken(db, user.id, resetToken, resetTokenExpiresAt);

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
<p style="margin:0 0 16px;">Hi ${esc(user.name)},</p>
<p style="margin:0 0 20px;">Someone requested a password reset for your ${esc(an)} Admin account. Click the button below to choose a new password. The link expires in <strong>1 hour</strong>.</p>
<p style="margin:0;font-size:13px;color:#6B6560;">If you didn't request this, you can safely ignore this email.</p>`,
        cta: { label: 'Reset password', url: resetUrl },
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
  const user = await findAdminByResetToken(db, token);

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
  const user = await findActiveAdminByResetToken(db, body.token);

  if (!user) return c.json({ error: 'Invalid or expired reset link' }, 404);
  if (user.resetTokenExpiresAt && new Date() > user.resetTokenExpiresAt) {
    return c.json({ error: 'Reset link has expired. Request a new one.' }, 410);
  }

  const bcrypt = await import('bcryptjs');
  const passwordHash = await bcrypt.hash(body.password, 12);

  await setAdminPasswordFromReset(db, user.id, passwordHash);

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
    await revokeAdminSessionByJti(db, raw.jti).catch(() => {});
  }

  return c.json({ ok: true });
}

export const adminRoute = new Hono<{ Variables: AdminVars }>();

// ── Auth ────────────────────────────────────────────────────────────────────

adminRoute.use('*', async (c, next) => {
  const auth = c.req.header('Authorization');
  if (!auth?.startsWith('Bearer ')) return c.json({ error: 'Unauthorized' }, 401);
  const bearer = auth.slice(7);

  const check = await checkAdminSession(bearer);
  if (!check.ok) return c.json({ error: REFUSAL_MESSAGES[check.reason] }, 401);
  const { payload } = check;

  // growth maps to admin at the API level; frontend gates growth-specific UI
  c.set('adminRole', payload.role === 'superadmin' ? 'superadmin' : 'admin');
  if (payload.email) c.set('adminEmail', payload.email);

  await next();
});

adminRoute.route('/', creditSettingsRoute);
adminRoute.route('/', deliverabilitySettingsRoute);
adminRoute.route('/', adminWhatsappLinkedRoute);
adminRoute.route('/', deliverabilityRoute);
adminRoute.route('/', paymentProvidersRoute);
adminRoute.route('/', emailProvidersRoute);
adminRoute.route('/', adminManagedBotsRoute);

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
    await appendAdminAudit(db, {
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

/**
 * Who is acting. A signed-in staff member is identified by the email in their verified session token. The first-run
 * sign-in with SUPER_ADMIN_PASSWORD carries no identity, so the X-Admin-Email header is used for the audit log only and must not
 * be trusted for approvals.
 */
function getActorEmail(c: Context<{ Variables: AdminVars }>): string | undefined {
  return c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined;
}

// ── GET /admin/orgs ─────────────────────────────────────────── both roles ──

adminRoute.get('/orgs', zValidator('query', pageQuery.extend({ search: searchQuery })), async (c) => {
  const page = await staffOrgsPage(getDb(), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  return c.json({
    orgs: page.items,
    adminRole: c.get('adminRole'),
    nextCursor: page.nextCursor,
    ...(page.total !== undefined && { total: page.total }),
  });
});

const orgIdParam = z.object({ id: z.string().uuid() });

// ── GET /admin/orgs/:id ─────────────────────────────────────── both roles ──

adminRoute.get('/orgs/:id', zValidator('param', orgIdParam), async (c) => {
  const db = getDb();
  const org = await getOrgForStaff(db, c.req.param('id'));
  if (!org) return c.json({ error: 'Not found' }, 404);
  return c.json({ org, memberCount: await countOrgMembersForStaff(db, org.id) });
});

// ── GET /admin/orgs/:id/members ─────────────────────────────── both roles ──

adminRoute.get('/orgs/:id/members', zValidator('param', orgIdParam), zValidator('query', pageQuery), async (c) => {
  const db = getDb();
  const org = await getOrgForStaff(db, c.req.param('id'));
  if (!org) return c.json({ error: 'Not found' }, 404);
  const page = await staffOrgMembersPage(db, org.id, c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  return c.json({
    members: page.items,
    nextCursor: page.nextCursor,
    ...(page.total !== undefined && { total: page.total }),
  });
});

// ── PATCH /admin/orgs/:id ───────────────────────────────── role-gated ──────
//   plan change → both roles
//   limit overrides, emergency stop, suspension → super admin only

const orgPatchSchema = z.object({
  plan: z.enum(['trial', 'seat']).optional(),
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

  const current = await getOrgForStaff(db, orgId);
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

  const updated = await updateOrgForStaff(db, orgId, updates);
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

  const current = await getOrgForStaff(db, orgId);
  if (!current) return c.json({ error: 'Not found' }, 404);
  if (current.suspendedAt) return c.json({ error: 'Organisation is already suspended' }, 409);

  const now = new Date();
  const updated = await updateOrgForStaff(db, orgId, {
    suspendedAt: now,
    suspendedReason: reason,
    emergencyStopActive: true,
    emergencyStopAt: now,
  });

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

  const current = await getOrgForStaff(db, orgId);
  if (!current) return c.json({ error: 'Not found' }, 404);

  const updated = await updateOrgForStaff(db, orgId, {
    suspendedAt: null,
    suspendedReason: null,
    emergencyStopActive: false,
  });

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

  const current = await getOrgForStaff(db, orgId);
  if (!current) return c.json({ error: 'Not found' }, 404);

  const baseDate = current.trialEndsAt && current.trialEndsAt > new Date() ? current.trialEndsAt : new Date();
  const newTrialEnd = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);

  const updated = await updateOrgForStaff(db, orgId, {
    trialEndsAt: newTrialEnd,
  });

  await recordTrialEvent(db, {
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

  const current = await getOrgForStaff(db, orgId);
  if (!current) return c.json({ error: 'Not found' }, 404);

  const newTrialEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const updated = await updateOrgForStaff(db, orgId, {
    trialEndsAt: newTrialEnd,
    plan: current.plan === 'seat' ? 'seat' : 'trial',
  });

  await recordTrialEvent(db, {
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
    afterState: { trialEndsAt: newTrialEnd, plan: updated?.plan, daysAdded: days },
    reason,
  });

  return c.json({ org: updated, newTrialEnd });
});

// ── GET /admin/orgs/:id/trial ────────────────────────────────── both roles ──

adminRoute.get('/orgs/:id/trial', async (c) => {
  const db = getDb();
  const orgId = c.req.param('id');

  const org = await getOrgTrialSummary(db, orgId);
  if (!org) return c.json({ error: 'Not found' }, 404);

  const events = await listTrialEventsForOrg(db, orgId, 50);

  const now = new Date();
  const daysRemaining = org.trialEndsAt
    ? Math.max(0, Math.ceil((org.trialEndsAt.getTime() - now.getTime()) / 86400000))
    : null;

  return c.json({ org, events, daysRemaining });
});

// ── GET /admin/users ────────────────────────────────────────── both roles ──

adminRoute.get(
  '/users',
  zValidator('query', pageQuery.extend({ email: searchQuery, name: searchQuery })),
  async (c) => {
    const page = await staffUsersPage(getDb(), c.req.valid('query'));
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json({
      users: page.items,
      nextCursor: page.nextCursor,
      ...(page.total !== undefined && { total: page.total }),
    });
  },
);

// ── GET /admin/analytics ─────────────────────────────────────── both roles ──

adminRoute.get('/analytics', async (c) => {
  const db = getDb();

  const { orgStats, planCounts, userTotal, recentOrgs, recentTrialEvents } = await getPlatformStatsForStaff(db);

  return c.json({
    orgs: {
      total: Number(orgStats?.total ?? 0),
      paid: Number(orgStats?.paid ?? 0),
      trial: Number(orgStats?.trial ?? 0),
      suspended: Number(orgStats?.suspended ?? 0),
      emergencyStop: Number(orgStats?.emergency ?? 0),
      byPlan: planCounts.map((r) => ({ plan: r.plan, count: Number(r.count) })),
    },
    users: { total: Number(userTotal) },
    recentOrgs,
    recentTrialActivity: recentTrialEvents,
  });
});

// ── GET /admin/audit-log ─────────────────────────────────────── both roles ──

adminRoute.get(
  '/audit-log',
  zValidator(
    'query',
    pageQuery.extend({
      targetId: searchQuery,
      action: searchQuery,
      actor: searchQuery,
      exact: z.enum(['true']).optional(),
    }),
  ),
  async (c) => {
    const { exact, ...query } = c.req.valid('query');
    const page = await staffAuditPage(getDb(), { ...query, exactAction: exact === 'true' });
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json({
      entries: page.items,
      nextCursor: page.nextCursor,
      ...(page.total !== undefined && { total: page.total }),
    });
  },
);

adminRoute.get('/audit-log/options', async (c) => c.json(await listAdminAuditOptions(getDb())));
// ── Trial pause / resume ─────────────────────────────────── super admin only ──

const trialPauseSchema = z.object({ reason: z.string().min(1) });

adminRoute.post('/orgs/:id/trial/pause', zValidator('json', trialPauseSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const orgId = c.req.param('id');
  const { reason } = c.req.valid('json');

  const current = await getOrgForStaff(db, orgId);
  if (!current) return c.json({ error: 'Not found' }, 404);
  if (current.trialPausedAt) return c.json({ error: 'Trial is already paused' }, 409);

  const now = new Date();
  const updated = await updateOrgForStaff(db, orgId, { trialPausedAt: now, trialPausedReason: reason });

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

  const current = await getOrgForStaff(db, orgId);
  if (!current) return c.json({ error: 'Not found' }, 404);
  if (!current.trialPausedAt) return c.json({ error: 'Trial is not paused' }, 409);

  const updated = await updateOrgForStaff(db, orgId, { trialPausedAt: null, trialPausedReason: null });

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
  const rows = await listFeatureFlags(db);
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

  const current = await getFeatureFlag(db, flag, tier);
  if (!current) return c.json({ error: 'Flag/tier not found' }, 404);

  const updated = await setFeatureFlag(db, flag, tier, enabled, actorEmail ?? c.get('adminRole'));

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

  const current = await getFeatureFlag(db, flag, tier);
  if (!current) return c.json({ error: 'Flag/tier not found' }, 404);

  const updated = await setFeatureFlag(db, flag, tier, enabled, actorEmail ?? c.get('adminRole'));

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
  const global = await listFeatureFlags(db);
  const overrides = await listOrgFeatureOverrides(db, orgId);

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

  const override = await upsertOrgFeatureOverride(db, {
    orgId,
    flag: body.flag,
    enabled: body.enabled,
    reason: body.reason,
    actorEmail,
    ...(body.expiresAt && { expiresAt: new Date(body.expiresAt) }),
  });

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

  await upsertOrgFeatureOverride(db, {
    orgId,
    flag,
    enabled: body.enabled,
    reason: body.reason,
    actorEmail,
    ...(body.expiresAt && { expiresAt: new Date(body.expiresAt) }),
  });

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

  await deleteOrgFeatureOverride(db, orgId, flag);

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

adminRoute.get('/orgs/:id/overrides', zValidator('query', pageQuery), async (c) => {
  const page = await staffOverrideHistoryPage(getDb(), c.req.param('id'), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  return c.json({
    history: page.items,
    nextCursor: page.nextCursor,
    ...(page.total !== undefined && { total: page.total }),
  });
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

  const org = await getOrgForStaff(db, orgId);
  if (!org) return c.json({ error: 'Not found' }, 404);
  if (org.deleting) return c.json({ error: 'Deletion already queued for this org' }, 409);

  const approvalHours = parseInt(process.env['ADMIN_APPROVAL_EXPIRY_HOURS'] ?? '1', 10);
  const expiresAt = new Date(Date.now() + approvalHours * 60 * 60 * 1000);

  const entry = await queueOrgDeletion(db, {
    requestedBy: actorEmail,
    orgId,
    orgName: org.name,
    reason,
    expiresAt,
  });
  if (!entry) return c.json({ error: 'Failed to create approval entry' }, 500);

  await markOrgDeleting(db, orgId, true);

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

  const org = await getOrgForStaff(db, orgId);
  if (!org) return c.json({ error: 'Org not found' }, 404);

  let targetUserId = userId;
  if (!targetUserId) {
    const owner = await findOrgOwner(db, orgId);
    if (!owner) {
      const anyMember = await findAnyOrgMember(db, orgId);
      if (!anyMember) return c.json({ error: 'No members in org to impersonate' }, 404);
      targetUserId = anyMember.id;
    } else {
      targetUserId = owner.id;
    }
  }

  const user = await getUserForStaff(db, targetUserId);
  if (!user || user.orgId !== orgId) return c.json({ error: 'User not in org' }, 404);

  const token = randomBytes(32).toString('hex');
  const impersonationMinutes = parseInt(process.env['ADMIN_IMPERSONATION_MINUTES'] ?? '30', 10);
  const expiresAt = new Date(Date.now() + impersonationMinutes * 60 * 1000);

  await startImpersonation(db, {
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

  await endImpersonation(db, token);

  return c.json({ ok: true });
});

// ── Approval queue ────────────────────────────────────────── super admin only ──

adminRoute.get('/approval-queue', zValidator('query', pageQuery.extend({ status: searchQuery })), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const page = await staffApprovalsPage(getDb(), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  return c.json({
    entries: page.items,
    nextCursor: page.nextCursor,
    ...(page.total !== undefined && { total: page.total }),
  });
});

const approvalReviewSchema = z.object({ reason: z.string().min(1) });

adminRoute.post('/approval-queue/:id/approve', zValidator('json', approvalReviewSchema), async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const entryId = c.req.param('id');
  const { reason } = c.req.valid('json');
  const reviewerEmail = c.get('adminEmail');
  if (!reviewerEmail)
    return c.json({ error: 'Approving needs a named admin sign-in, not the first-run password' }, 403);

  const entry = await getApprovalEntry(db, entryId);
  if (!entry) return c.json({ error: 'Not found' }, 404);
  if (entry.status !== 'pending') return c.json({ error: 'Entry is not pending' }, 409);
  if (entry.requestedBy.toLowerCase() === reviewerEmail.toLowerCase())
    return c.json({ error: 'Cannot approve your own request' }, 403);
  if (entry.expiresAt < new Date()) return c.json({ error: 'Request has expired' }, 410);

  // Run the approved action first: the entry is marked approved only once it has happened.
  if (entry.actionType === 'org.delete' && entry.orgId) {
    await purgeOrgAndAllData(db, entry.orgId);
  }

  await reviewApprovalEntry(db, entryId, { status: 'approved', reviewedBy: reviewerEmail, reviewReason: reason });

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

  const entry = await getApprovalEntry(db, entryId);
  if (!entry) return c.json({ error: 'Not found' }, 404);
  if (entry.status !== 'pending') return c.json({ error: 'Entry is not pending' }, 409);

  await reviewApprovalEntry(db, entryId, { status: 'rejected', reviewedBy: reviewerEmail, reviewReason: reason });

  // Unmark deleting if this was an org delete request
  if (entry.actionType === 'org.delete' && entry.orgId) {
    await markOrgDeleting(db, entry.orgId, false);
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
  const rows = await listActiveAdminUsers(db);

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

  const existing = await findAdminByEmail(db, body.email);
  if (existing) return c.json({ error: 'Email already exists' }, 409);

  // Generate a 48-char URL-safe invite token (expires in 72 hours)
  const inviteToken = randomBytes(36).toString('base64url');
  const inviteExpiresAt = new Date(Date.now() + 72 * 3600 * 1000);

  const created = await createAdminInvite(db, {
    email: body.email,
    name: body.name,
    role: body.role,
    inviteToken,
    inviteExpiresAt,
  });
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
<p style="margin:0 0 16px;">Hi ${esc(body.name)},</p>
<p style="margin:0 0 20px;">You've been invited to join the ${esc(an)} Admin panel as <strong>${esc(roleLabel)}</strong>.</p>
<p style="margin:0;font-size:13px;color:#6B6560;">This link expires in 72 hours. If you weren't expecting this, you can safely ignore it.</p>`,
        cta: { label: 'Set up your account', url: setupUrl },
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

  const existing = await findAdminById(db, id);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const updates: Record<string, unknown> = {};
  if (body.role !== undefined) updates['role'] = body.role;
  if (body.name !== undefined) updates['name'] = body.name;
  if (body.deactivate === true) updates['deactivatedAt'] = new Date();
  if (Object.keys(updates).length === 0) return c.json({ error: 'No fields to update' }, 400);

  const updated = await updateAdminUser(db, id, updates);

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
  const user = await findActiveAdminById(db, id);

  if (!user) return c.json({ error: 'Not found' }, 404);
  if (user.passwordHash) return c.json({ error: 'Account is already active — no invite to resend' }, 409);

  const inviteToken = randomBytes(36).toString('base64url');
  const inviteExpiresAt = new Date(Date.now() + 72 * 3600 * 1000);
  await saveAdminInviteToken(db, id, inviteToken, inviteExpiresAt);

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
<p style="margin:0 0 16px;">Hi ${esc(user.name)},</p>
<p style="margin:0 0 20px;">Your invitation to join the ${esc(an)} Admin panel as <strong>${esc(roleLabel)}</strong> has been resent with a fresh link.</p>
<p style="margin:0;font-size:13px;color:#6B6560;">This link expires in 72 hours.</p>`,
        cta: { label: 'Set up your account', url: setupUrl },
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

  const existing = await findAdminById(db, id);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await deactivateAdminUser(db, id);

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
  const rows = await listLiveAdminSessions(db, now);
  return c.json({ sessions: rows });
});

adminRoute.post('/sessions/:id/revoke', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin only' }, 403);
  const db = getDb();
  const id = c.req.param('id');
  const session = await getAdminSession(db, id);
  if (!session) return c.json({ error: 'Session not found' }, 404);
  await revokeAdminSession(db, id);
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
  const rows = await listSystemSettings(db);
  return c.json({ settings: rows });
});

const systemSettingPatchSchema = z.object({
  value: z.string().min(1),
});

adminRoute.patch('/system-settings/:key', async (c) => {
  if (c.get('adminRole') !== 'superadmin') return c.json({ error: 'Super admin required' }, 403);
  const db = getDb();
  const key = c.req.param('key');

  const existing = await getSystemSettingRow(db, key);
  if (!existing) return c.json({ error: 'Unknown setting key' }, 404);
  if (key === ACTIVE_EMAIL_PROVIDER_KEY) {
    return c.json(
      { error: 'Change the email provider on the Email providers page, which checks the change first.' },
      400,
    );
  }
  if (PROVIDER_SETTING_KEYS.includes(key)) {
    return c.json(
      { error: 'Change payment providers on the Payment providers page, which checks the change first.' },
      400,
    );
  }

  let body: z.infer<typeof systemSettingPatchSchema>;
  try {
    body = systemSettingPatchSchema.parse(await c.req.json());
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  const actorEmail = getActorEmail(c) ?? 'superadmin';
  await updateSystemSettingValue(db, key, body.value, actorEmail);

  if (key === 'app_name') invalidateAppNameCache();
  if (key === 'logo_url') invalidateLogoUrlCache();

  await logAction({
    role: c.get('adminRole'),
    actorEmail,
    action: 'system_setting.update',
    targetType: 'system_setting',
    targetId: key,
    targetName: key,
    beforeState: { key, value: existing.value },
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
  const suppressionEvents = await listRecentSuppressions(db, since);

  // Per-org delivery counts last 24h vs last 30-day average (for volume anomaly flags)
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const last24h = await countDeliveriesByOrgSince(db, oneDayAgo);
  const last30d = await countDeliveriesByOrgSince(db, thirtyDaysAgo);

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
  if (!(await deleteSuppression(db, id))) return c.json({ error: 'Not found' }, 404);
  return c.json({ removed: true });
});
