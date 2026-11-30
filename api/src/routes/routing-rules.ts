import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, asc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { routingRules } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const routingRulesRoute = new Hono<HonoEnv>();

routingRulesRoute.use(orgContext);

const conditionSchema = z.object({
  field: z.string().min(1),
  operator: z.enum(['eq', 'ne', 'contains', 'gt', 'lt', 'in']),
  value: z.unknown(),
});

const destinationSchema = z.object({
  type: z.enum(['channel', 'partner', 'ops_channel', 'webhook']),
  targetId: z.string().uuid().optional(),
  partnerId: z.string().uuid().optional(),
  webhookUrl: z.string().url().optional(),
});

const createSchema = z.object({
  name: z.string().min(1).max(200),
  spaceId: z.string().uuid().optional(),
  conditions: z.array(conditionSchema).default([]),
  destinations: z.array(destinationSchema).min(1),
  sortOrder: z.number().int().default(0),
  enabled: z.boolean().default(true),
});

const updateSchema = createSchema.partial();

routingRulesRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const rows = await db
    .select()
    .from(routingRules)
    .where(eq(routingRules.orgId, orgId))
    .orderBy(asc(routingRules.sortOrder), asc(routingRules.createdAt));

  return c.json({ routingRules: rows });
});

routingRulesRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const [created] = await db
    .insert(routingRules)
    .values({
      orgId,
      name: body.name,
      ...(body.spaceId && { spaceId: body.spaceId }),
      conditions: body.conditions,
      destinations: body.destinations,
      sortOrder: body.sortOrder,
      enabled: body.enabled,
    })
    .returning();

  if (!created) return c.json({ error: 'Failed to create routing rule' }, 500);
  return c.json({ routingRule: created }, 201);
});

routingRulesRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const row = await db.query.routingRules.findFirst({
    where: and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)),
  });

  if (!row) return c.json({ error: 'Not found' }, 404);
  return c.json({ routingRule: row });
});

routingRulesRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.routingRules.findFirst({
    where: and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const [updated] = await db
    .update(routingRules)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.conditions !== undefined && { conditions: body.conditions }),
      ...(body.destinations !== undefined && { destinations: body.destinations }),
      ...(body.sortOrder !== undefined && { sortOrder: body.sortOrder }),
      ...(body.enabled !== undefined && { enabled: body.enabled }),
      updatedAt: new Date(),
    })
    .where(and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)))
    .returning();

  return c.json({ routingRule: updated });
});

routingRulesRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await db
    .delete(routingRules)
    .where(and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)))
    .returning();

  if (deleted.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});

routingRulesRoute.post('/apply-defaults', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  // Create sensible default routing rules if none exist
  const existing = await db.select().from(routingRules).where(eq(routingRules.orgId, orgId));

  if (existing.length > 0) {
    return c.json({ message: 'Routing rules already exist', count: existing.length });
  }

  const created = await db
    .insert(routingRules)
    .values([
      {
        orgId,
        name: 'Route incidents to ops',
        conditions: [{ field: 'classification', operator: 'eq', value: 'incident' }],
        destinations: [{ type: 'ops_channel' }],
        sortOrder: 0,
        enabled: true,
      },
      {
        orgId,
        name: 'Route questions to ops',
        conditions: [{ field: 'classification', operator: 'eq', value: 'question' }],
        destinations: [{ type: 'ops_channel' }],
        sortOrder: 1,
        enabled: true,
      },
    ])
    .returning();

  return c.json({ created: created.length, routingRules: created });
});
