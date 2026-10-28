import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, desc, count, sql, ilike } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs, users, planConfigs, adminAuditLog, trialEvents } from '../db/index.js';

type AdminVars = { adminRole: 'admin' | 'superadmin' };

export const adminRoute = new Hono<{ Variables: AdminVars }>();

// ── Auth ────────────────────────────────────────────────────────────────────

adminRoute.use('*', async (c, next) => {
  const adminKey = process.env['ADMIN_API_KEY'];
  const superKey = process.env['SUPER_ADMIN_API_KEY'];
  if (!adminKey && !superKey) return c.json({ error: 'Admin API not configured' }, 503);

  const auth = c.req.header('Authorization');
  if (superKey && auth === `Bearer ${superKey}`) {
    c.set('adminRole', 'superadmin');
    await next();
    return;
  }
  if (adminKey && auth === `Bearer ${adminKey}`) {
    c.set('adminRole', 'admin');
    await next();
    return;
  }
  return c.json({ error: 'Unauthorized' }, 401);
});

// ── Helper: write audit log entry ───────────────────────────────────────────

async function logAction(params: {
  role: 'admin' | 'superadmin';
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

// ── GET /admin/orgs ─────────────────────────────────────────── both roles ──

adminRoute.get('/orgs', async c => {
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

adminRoute.get('/orgs/:id', async c => {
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

adminRoute.patch('/orgs/:id', zValidator('json', orgPatchSchema), async c => {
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
  if (body.plan !== undefined)                 updates['plan'] = body.plan;
  if (body.planOverrideChannels !== undefined) updates['planOverrideChannels'] = body.planOverrideChannels;
  if (body.planOverrideSeats !== undefined)    updates['planOverrideSeats'] = body.planOverrideSeats;
  if (body.planOverrideSpaces !== undefined)   updates['planOverrideSpaces'] = body.planOverrideSpaces;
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

adminRoute.post('/orgs/:id/suspend', zValidator('json', suspendSchema), async c => {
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

adminRoute.delete('/orgs/:id/suspend', async c => {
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

adminRoute.post('/orgs/:id/trial/extend', zValidator('json', trialExtendSchema), async c => {
  const db = getDb();
  const orgId = c.req.param('id');
  const { days, reason } = c.req.valid('json');
  const role = c.get('adminRole');

  const current = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!current) return c.json({ error: 'Not found' }, 404);

  const baseDate = current.trialEndsAt && current.trialEndsAt > new Date()
    ? current.trialEndsAt
    : new Date();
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

adminRoute.post('/orgs/:id/trial/reset', zValidator('json', trialResetSchema), async c => {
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

adminRoute.get('/orgs/:id/trial', async c => {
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

adminRoute.get('/plan-configs', async c => {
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
});

adminRoute.patch('/plan-configs/:plan', zValidator('json', planConfigPatchSchema), async c => {
  if (c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to edit plan configs' }, 403);
  }
  const db = getDb();
  const body = c.req.valid('json');
  const plan = c.req.param('plan');

  const current = await db.query.planConfigs.findFirst({ where: eq(planConfigs.plan, plan) });
  if (!current) return c.json({ error: 'Plan not found' }, 404);

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (body.maxChannels !== undefined)       updates['maxChannels'] = body.maxChannels;
  if (body.maxSeats !== undefined)          updates['maxSeats'] = body.maxSeats;
  if (body.maxSpaces !== undefined)         updates['maxSpaces'] = body.maxSpaces;
  if (body.features !== undefined)          updates['features'] = body.features;
  if (body.monthlyPriceCents !== undefined) updates['monthlyPriceCents'] = body.monthlyPriceCents;

  const [updated] = await db
    .update(planConfigs)
    .set(updates)
    .where(eq(planConfigs.plan, plan))
    .returning();

  const beforeState: Record<string, unknown> = {};
  const afterState: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    beforeState[key] = (current as Record<string, unknown>)[key];
    afterState[key] = (body as Record<string, unknown>)[key];
  }

  await logAction({
    role: c.get('adminRole'),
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

adminRoute.get('/users', async c => {
  const db = getDb();
  const email = c.req.query('email');
  const rows = email
    ? await db
        .select({ id: users.id, email: users.email, name: users.name, orgId: users.orgId, orgRole: users.orgRole, createdAt: users.createdAt })
        .from(users)
        .where(eq(users.email, email))
    : await db
        .select({ id: users.id, email: users.email, name: users.name, orgId: users.orgId, orgRole: users.orgRole, createdAt: users.createdAt })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(100);
  return c.json({ users: rows });
});

// ── GET /admin/analytics ─────────────────────────────────────── both roles ──

adminRoute.get('/analytics', async c => {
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

  const planCounts = await db
    .select({ plan: orgs.plan, count: count() })
    .from(orgs)
    .groupBy(orgs.plan);

  const [userStats] = await db
    .select({ total: count() })
    .from(users);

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
      byPlan: planCounts.map(r => ({ plan: r.plan, count: Number(r.count) })),
    },
    users: { total: Number(userStats?.total ?? 0) },
    recentOrgs,
    recentTrialActivity: recentTrialEvents,
  });
});

// ── GET /admin/audit-log ─────────────────────────────────────── both roles ──

adminRoute.get('/audit-log', async c => {
  const db = getDb();
  const limitRaw = Number(c.req.query('limit') ?? '50');
  const limit = Math.min(Math.max(1, limitRaw), 200);
  const targetId = c.req.query('targetId');
  const action = c.req.query('action');

  let query = db
    .select()
    .from(adminAuditLog)
    .$dynamic();

  if (targetId) {
    query = query.where(eq(adminAuditLog.targetId, targetId));
  }

  const entries = await query.orderBy(desc(adminAuditLog.createdAt)).limit(limit);
  const filtered = action
    ? entries.filter(e => e.action.startsWith(action))
    : entries;

  return c.json({ entries: filtered, total: filtered.length });
});
