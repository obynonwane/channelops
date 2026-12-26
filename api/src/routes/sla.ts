import { Hono } from 'hono';
import { z } from 'zod';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { getDb } from '../database.js';
import {
  createSlaConfig,
  deleteSlaConfig,
  getSlaConfig,
  listSlaBreaches,
  listSlaConfigs,
  updateSlaConfig,
} from '../repositories/sla.js';
import { callerOf, resolveSpaceScope } from '../lib/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const slaRoute = new Hono<HonoEnv>();

slaRoute.use(orgContext);
const settingsAdmin = requireOrgAdmin('Only Org Owners and Org Admins can manage SLA settings.');
slaRoute.use('/configs', settingsAdmin);
slaRoute.use('/configs/*', settingsAdmin);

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
    const rows = await listSlaConfigs(db, orgId);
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
    const row = await createSlaConfig(db, orgId, parsed.data);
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
    const existing = await getSlaConfig(db, orgId, id);
    if (!existing) return c.json({ error: 'SLA configuration not found' }, 404);
    const updated = await updateSlaConfig(db, orgId, id, parsed.data);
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
    const existing = await getSlaConfig(db, orgId, id);
    if (!existing) return c.json({ error: 'SLA configuration not found' }, 404);
    await deleteSlaConfig(db, orgId, id);
    return c.body(null, 204);
  } catch {
    return c.json({ error: 'Failed to delete SLA configuration' }, 500);
  }
});

// GET /api/sla/breaches
slaRoute.get('/breaches', async (c) => {
  const { orgId } = c.var;
  const { from, to, conversationId, spaceId } = c.req.query();
  const db = getDb();
  try {
    const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const filter: { from?: Date; to?: Date; conversationId?: string; scope: typeof scope } = { scope };
    if (from) {
      const d = new Date(from);
      if (isNaN(d.getTime())) return c.json({ error: 'Invalid from date' }, 400);
      filter.from = d;
    }
    if (to) {
      const d = new Date(to);
      if (isNaN(d.getTime())) return c.json({ error: 'Invalid to date' }, 400);
      filter.to = d;
    }
    if (conversationId) filter.conversationId = conversationId;
    const rows = await listSlaBreaches(db, orgId, filter);
    return c.json({ data: rows });
  } catch {
    return c.json({ error: 'Failed to load SLA breaches' }, 500);
  }
});
