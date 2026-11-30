import { Hono } from 'hono';
import { z } from 'zod';
import { eq, and, desc, gte, lte } from 'drizzle-orm';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { slaConfigs, slaBreaches } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const slaRoute = new Hono<HonoEnv>();

slaRoute.use(orgContext);

const configSchema = z.object({
  name: z.string().min(1).max(200),
  responseTimeMinutes: z.number().int().min(1).max(10080), // max 1 week
  priority: z.enum(['urgent', 'normal', 'low', 'all']).default('urgent'),
  breachAlertChannelIds: z.array(z.string().uuid()).default([]),
  spaceId: z.string().uuid().optional(),
  active: z.boolean().default(true),
});

// GET /api/sla/configs
slaRoute.get('/configs', async (c) => {
  const { orgId } = c.var;
  const db = getDb();
  try {
    const rows = await db
      .select()
      .from(slaConfigs)
      .where(eq(slaConfigs.orgId, orgId))
      .orderBy(desc(slaConfigs.createdAt));
    return c.json({ data: rows });
  } catch {
    return c.json({ error: 'Failed to load SLA configurations' }, 500);
  }
});

// POST /api/sla/configs
slaRoute.post('/configs', async (c) => {
  const { orgId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Only org owners and admins can manage SLA configurations' }, 403);
  }
  const body = await c.req.json<unknown>();
  const parsed = configSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const db = getDb();
  try {
    const [row] = await db
      .insert(slaConfigs)
      .values({ orgId, ...parsed.data })
      .returning();
    return c.json(row, 201);
  } catch {
    return c.json({ error: 'Failed to create SLA configuration' }, 500);
  }
});

// PATCH /api/sla/configs/:id
slaRoute.patch('/configs/:id', async (c) => {
  const { orgId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Forbidden' }, 403);
  }
  const { id } = c.req.param();
  const body = await c.req.json<unknown>();
  const parsed = configSchema.partial().safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const db = getDb();
  try {
    const existing = await db.query.slaConfigs.findFirst({
      where: and(eq(slaConfigs.id, id), eq(slaConfigs.orgId, orgId)),
    });
    if (!existing) return c.json({ error: 'SLA configuration not found' }, 404);
    const [updated] = await db.update(slaConfigs).set(parsed.data).where(eq(slaConfigs.id, id)).returning();
    return c.json(updated);
  } catch {
    return c.json({ error: 'Failed to update SLA configuration' }, 500);
  }
});

// DELETE /api/sla/configs/:id
slaRoute.delete('/configs/:id', async (c) => {
  const { orgId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Forbidden' }, 403);
  }
  const { id } = c.req.param();
  const db = getDb();
  try {
    const existing = await db.query.slaConfigs.findFirst({
      where: and(eq(slaConfigs.id, id), eq(slaConfigs.orgId, orgId)),
    });
    if (!existing) return c.json({ error: 'SLA configuration not found' }, 404);
    await db.delete(slaConfigs).where(eq(slaConfigs.id, id));
    return c.body(null, 204);
  } catch {
    return c.json({ error: 'Failed to delete SLA configuration' }, 500);
  }
});

// GET /api/sla/breaches
slaRoute.get('/breaches', async (c) => {
  const { orgId } = c.var;
  const { from, to, conversationId } = c.req.query();
  const db = getDb();
  try {
    const conditions = [eq(slaBreaches.orgId, orgId)];
    if (from) {
      const d = new Date(from);
      if (isNaN(d.getTime())) return c.json({ error: 'Invalid from date' }, 400);
      conditions.push(gte(slaBreaches.breachedAt, d));
    }
    if (to) {
      const d = new Date(to);
      if (isNaN(d.getTime())) return c.json({ error: 'Invalid to date' }, 400);
      conditions.push(lte(slaBreaches.breachedAt, d));
    }
    if (conversationId) conditions.push(eq(slaBreaches.conversationId, conversationId));
    const rows = await db
      .select()
      .from(slaBreaches)
      .where(and(...conditions))
      .orderBy(desc(slaBreaches.breachedAt))
      .limit(100);
    return c.json({ data: rows });
  } catch {
    return c.json({ error: 'Failed to load SLA breaches' }, 500);
  }
});
