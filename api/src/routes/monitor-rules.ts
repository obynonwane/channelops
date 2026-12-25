/**
 * Monitor routing rules — rule engine on top of endpoint monitors (§11.9).
 * When a check fires, rules are evaluated and destinations executed.
 */

import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { monitorAccess } from '../lib/monitor-access.js';
import { destinationsError } from '../services/monitor-space.js';
import {
  createMonitorRule,
  deleteMonitorRule,
  getMonitorRule,
  getMonitorRuleWithChildren,
  listMonitorRules,
  updateMonitorRule,
} from '../repositories/monitor-rules.js';
import type { MonitorRuleChanges } from '../repositories/monitor-rules.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const monitorRulesRoute = new Hono<HonoEnv>();
monitorRulesRoute.use(orgContext);

const conditionSchema = z.object({
  field: z.enum(['status_code', 'response_time_ms', 'body_contains', 'consecutive_failures']),
  operator: z.enum(['eq', 'neq', 'gt', 'lt', 'contains', 'not_contains']),
  value: z.string().min(1),
});

const destinationSchema = z.object({
  type: z.enum(['announce_partner', 'announce_channel', 'create_ticket', 'email']),
  config: z.record(z.string(), z.unknown()),
});

const ruleSchema = z.object({
  name: z.string().min(1).max(200),
  enabled: z.boolean().optional(),
  stopOnMatch: z.boolean().optional(),
  cooldownMinutes: z.number().int().min(0).max(10080).optional(), // max 1 week
  conditions: z.array(conditionSchema).min(1),
  destinations: z.array(destinationSchema).min(1),
});

// GET /api/monitors/:monitorId/rules
monitorRulesRoute.get('/:monitorId/rules', async (c) => {
  const { monitorId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const access = await monitorAccess(c, monitorId, 'Monitor not found');
  if ('error' in access) return access.error;

  const rules = await listMonitorRules(db, orgId, monitorId);
  return c.json({ rules });
});

// POST /api/monitors/:monitorId/rules
monitorRulesRoute.post('/:monitorId/rules', zValidator('json', ruleSchema), async (c) => {
  const { monitorId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const body = c.req.valid('json');
  const db = getDb();

  const access = await monitorAccess(c, monitorId, 'Monitor not found');
  if ('error' in access) return access.error;
  const scope = { orgId, spaceId: access.monitor.spaceId };
  const bad = await destinationsError(db, scope, body.destinations);
  if (bad) return c.json({ error: bad }, 400);

  const created = await createMonitorRule(db, scope, monitorId, {
    name: body.name,
    enabled: body.enabled ?? true,
    stopOnMatch: body.stopOnMatch ?? false,
    cooldownMinutes: body.cooldownMinutes ?? 60,
    conditions: body.conditions,
    destinations: body.destinations,
  });
  if (!created) return c.json({ error: 'Failed to create rule' }, 500);
  const { rule, conditions, destinations } = created;

  return c.json({ rule: { ...rule, conditions, destinations } }, 201);
});

// PATCH /api/monitors/:monitorId/rules/:ruleId
monitorRulesRoute.patch('/:monitorId/rules/:ruleId', zValidator('json', ruleSchema.partial()), async (c) => {
  const { monitorId, ruleId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const body = c.req.valid('json');
  const db = getDb();

  const access = await monitorAccess(c, monitorId, 'Rule not found');
  if ('error' in access) return access.error;
  const existing = await getMonitorRule(db, orgId, monitorId, ruleId);
  if (!existing) return c.json({ error: 'Rule not found' }, 404);
  const bad = await destinationsError(db, { orgId, spaceId: access.monitor.spaceId }, body.destinations);
  if (bad) return c.json({ error: bad }, 400);

  const set: MonitorRuleChanges = {};
  if (body.name !== undefined) set.name = body.name;
  if (body.enabled !== undefined) set.enabled = body.enabled;
  if (body.stopOnMatch !== undefined) set.stopOnMatch = body.stopOnMatch;
  if (body.cooldownMinutes !== undefined) set.cooldownMinutes = body.cooldownMinutes;

  const updated = await updateMonitorRule(db, orgId, ruleId, {
    changes: set,
    conditions: body.conditions,
    destinations: body.destinations,
  });
  if (!updated) return c.json({ error: 'Rule not found' }, 404);

  // Re-fetch to include updated conditions/destinations (consistent with POST response)
  const full = await getMonitorRuleWithChildren(db, orgId, ruleId);
  if (!full) return c.json({ error: 'Rule not found' }, 404);
  return c.json({ rule: full });
});

// DELETE /api/monitors/:monitorId/rules/:ruleId
monitorRulesRoute.delete('/:monitorId/rules/:ruleId', async (c) => {
  const { monitorId, ruleId } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const access = await monitorAccess(c, monitorId, 'Rule not found');
  if ('error' in access) return access.error;
  const existing = await getMonitorRule(db, orgId, monitorId, ruleId);
  if (!existing) return c.json({ error: 'Rule not found' }, 404);

  await deleteMonitorRule(db, orgId, ruleId);
  return c.json({ ok: true });
});
