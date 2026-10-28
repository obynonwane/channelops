import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs, users, planConfigs } from '../db/index.js';

type AdminVars = { adminRole: 'admin' | 'superadmin' };

export const adminRoute = new Hono<{ Variables: AdminVars }>();

// Auth — accepts ADMIN_API_KEY (system admin) or SUPER_ADMIN_API_KEY (super admin)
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

// ── GET /admin/orgs ─────────────────────────────────────────── both roles ──

adminRoute.get('/orgs', async c => {
  const db = getDb();
  const allOrgs = await db
    .select({
      id: orgs.id,
      slug: orgs.slug,
      name: orgs.name,
      plan: orgs.plan,
      trialEndsAt: orgs.trialEndsAt,
      emergencyStopActive: orgs.emergencyStopActive,
      stripeCustomerId: orgs.stripeCustomerId,
      createdAt: orgs.createdAt,
    })
    .from(orgs)
    .orderBy(desc(orgs.createdAt));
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
//   plan change   → both roles
//   limit overrides + emergency stop → super admin only

const orgPatchSchema = z.object({
  plan: z.enum(['trial', 'starter', 'pro', 'growth', 'scale', 'enterprise']).optional(),
  planOverrideChannels: z.number().int().nullable().optional(),
  planOverrideSeats: z.number().int().nullable().optional(),
  planOverrideSpaces: z.number().int().nullable().optional(),
  emergencyStopActive: z.boolean().optional(),
  suspended: z.boolean().optional(),
});

adminRoute.patch('/orgs/:id', zValidator('json', orgPatchSchema), async c => {
  const db = getDb();
  const body = c.req.valid('json');
  const role = c.get('adminRole');

  const superOnly =
    body.planOverrideChannels !== undefined ||
    body.planOverrideSeats !== undefined ||
    body.planOverrideSpaces !== undefined ||
    body.emergencyStopActive !== undefined ||
    body.suspended !== undefined;

  if (superOnly && role !== 'superadmin') {
    return c.json({ error: 'Super admin access required for limit overrides and emergency stop' }, 403);
  }

  const updates: Record<string, unknown> = {};
  if (body.plan !== undefined)                 updates['plan'] = body.plan;
  if (body.planOverrideChannels !== undefined) updates['planOverrideChannels'] = body.planOverrideChannels;
  if (body.planOverrideSeats !== undefined)    updates['planOverrideSeats'] = body.planOverrideSeats;
  if (body.planOverrideSpaces !== undefined)   updates['planOverrideSpaces'] = body.planOverrideSpaces;
  if (body.emergencyStopActive !== undefined)  updates['emergencyStopActive'] = body.emergencyStopActive;
  if (Object.keys(updates).length === 0) return c.json({ error: 'No fields to update' }, 400);

  const [updated] = await db.update(orgs).set(updates).where(eq(orgs.id, c.req.param('id'))).returning();
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ org: updated });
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
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (body.maxChannels !== undefined)       updates['maxChannels'] = body.maxChannels;
  if (body.maxSeats !== undefined)          updates['maxSeats'] = body.maxSeats;
  if (body.maxSpaces !== undefined)         updates['maxSpaces'] = body.maxSpaces;
  if (body.features !== undefined)          updates['features'] = body.features;
  if (body.monthlyPriceCents !== undefined) updates['monthlyPriceCents'] = body.monthlyPriceCents;
  const [updated] = await db
    .update(planConfigs)
    .set(updates)
    .where(eq(planConfigs.plan, c.req.param('plan')))
    .returning();
  if (!updated) return c.json({ error: 'Plan not found' }, 404);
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
