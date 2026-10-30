/**
 * Monitor routing rules — rule engine on top of endpoint monitors (§11.9).
 * When a check fires, rules are evaluated and destinations executed.
 */

import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  endpointMonitorRules,
  endpointMonitorRuleConditions,
  endpointMonitorRuleDestinations,
} from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const monitorRulesRoute = new Hono<HonoEnv>();
monitorRulesRoute.use(orgContext);

const conditionSchema = z.object({
  field:    z.enum(['status_code', 'response_time_ms', 'body_contains', 'consecutive_failures']),
  operator: z.enum(['eq', 'neq', 'gt', 'lt', 'contains', 'not_contains']),
  value:    z.string().min(1),
});

const destinationSchema = z.object({
  type:   z.enum(['announce_partner', 'announce_channel', 'create_ticket', 'email']),
  config: z.record(z.string(), z.unknown()),
});

const ruleSchema = z.object({
  name:            z.string().min(1).max(200),
  enabled:         z.boolean().optional(),
  stopOnMatch:     z.boolean().optional(),
  cooldownMinutes: z.number().int().min(0).max(10080).optional(), // max 1 week
  conditions:      z.array(conditionSchema).min(1),
  destinations:    z.array(destinationSchema).min(1),
});

// GET /api/monitors/:monitorId/rules
monitorRulesRoute.get('/:monitorId/rules', async c => {
  const { monitorId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const rules = await db.query.endpointMonitorRules.findMany({
    where: and(
      eq(endpointMonitorRules.monitorId, monitorId),
      eq(endpointMonitorRules.orgId, orgId),
    ),
    with: {
      conditions:   true,
      destinations: true,
    },
    orderBy: (r, { asc }) => [asc(r.createdAt)],
  });

  return c.json({ rules });
});

// POST /api/monitors/:monitorId/rules
monitorRulesRoute.post('/:monitorId/rules', zValidator('json', ruleSchema), async c => {
  const { monitorId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const body = c.req.valid('json');
  const db = getDb();

  const [rule] = await db.insert(endpointMonitorRules).values({
    monitorId,
    orgId,
    name:            body.name,
    enabled:         body.enabled ?? true,
    stopOnMatch:     body.stopOnMatch ?? false,
    cooldownMinutes: body.cooldownMinutes ?? 60,
  }).returning();

  if (!rule) return c.json({ error: 'Failed to create rule' }, 500);

  const conditions = await db.insert(endpointMonitorRuleConditions)
    .values(body.conditions.map(cond => ({ ...cond, ruleId: rule.id })))
    .returning();

  const destinations = await db.insert(endpointMonitorRuleDestinations)
    .values(body.destinations.map(dest => ({ type: dest.type, config: dest.config, ruleId: rule.id })))
    .returning();

  return c.json({ rule: { ...rule, conditions, destinations } }, 201);
});

// PATCH /api/monitors/:monitorId/rules/:ruleId
monitorRulesRoute.patch('/:monitorId/rules/:ruleId', zValidator('json', ruleSchema.partial()), async c => {
  const { monitorId, ruleId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.endpointMonitorRules.findFirst({
    where: and(
      eq(endpointMonitorRules.id, ruleId),
      eq(endpointMonitorRules.monitorId, monitorId),
      eq(endpointMonitorRules.orgId, orgId),
    ),
  });
  if (!existing) return c.json({ error: 'Rule not found' }, 404);

  const set: Partial<typeof existing> = {};
  if (body.name !== undefined) set.name = body.name;
  if (body.enabled !== undefined) set.enabled = body.enabled;
  if (body.stopOnMatch !== undefined) set.stopOnMatch = body.stopOnMatch;
  if (body.cooldownMinutes !== undefined) set.cooldownMinutes = body.cooldownMinutes;

  const [updated] = await db.update(endpointMonitorRules).set(set)
    .where(eq(endpointMonitorRules.id, ruleId)).returning();

  // Replace conditions and destinations if provided
  if (body.conditions) {
    await db.delete(endpointMonitorRuleConditions).where(eq(endpointMonitorRuleConditions.ruleId, ruleId));
    await db.insert(endpointMonitorRuleConditions)
      .values(body.conditions.map(cond => ({ ...cond, ruleId })));
  }
  if (body.destinations) {
    await db.delete(endpointMonitorRuleDestinations).where(eq(endpointMonitorRuleDestinations.ruleId, ruleId));
    await db.insert(endpointMonitorRuleDestinations)
      .values(body.destinations.map(dest => ({ type: dest.type, config: dest.config, ruleId })));
  }

  // Re-fetch to include updated conditions/destinations (consistent with POST response)
  const full = await db.query.endpointMonitorRules.findFirst({
    where: eq(endpointMonitorRules.id, ruleId),
    with: { conditions: true, destinations: true },
  });
  return c.json({ rule: full ?? updated });
});

// DELETE /api/monitors/:monitorId/rules/:ruleId
monitorRulesRoute.delete('/:monitorId/rules/:ruleId', async c => {
  const { monitorId, ruleId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const existing = await db.query.endpointMonitorRules.findFirst({
    where: and(
      eq(endpointMonitorRules.id, ruleId),
      eq(endpointMonitorRules.monitorId, monitorId),
      eq(endpointMonitorRules.orgId, orgId),
    ),
  });
  if (!existing) return c.json({ error: 'Rule not found' }, 404);

  await db.delete(endpointMonitorRules).where(eq(endpointMonitorRules.id, ruleId));
  return c.json({ ok: true });
});
