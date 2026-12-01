import { and, eq } from 'drizzle-orm';
import { endpointMonitorRuleConditions, endpointMonitorRuleDestinations, endpointMonitorRules } from '../db/index.js';
import type { Db } from '../db/index.js';

export type RuleCondition = { field: string; operator: string; value: string };
export type RuleDestination = { type: string; config: Record<string, unknown> };
export type MonitorRuleChanges = Partial<
  Pick<typeof endpointMonitorRules.$inferSelect, 'name' | 'enabled' | 'stopOnMatch' | 'cooldownMinutes'>
>;

export async function listMonitorRules(db: Db, orgId: string, monitorId: string) {
  return db.query.endpointMonitorRules.findMany({
    where: and(eq(endpointMonitorRules.monitorId, monitorId), eq(endpointMonitorRules.orgId, orgId)),
    with: { conditions: true, destinations: true },
    orderBy: (r, { asc }) => [asc(r.createdAt)],
  });
}

export async function getMonitorRule(db: Db, orgId: string, monitorId: string, ruleId: string) {
  return db.query.endpointMonitorRules.findFirst({
    where: and(
      eq(endpointMonitorRules.id, ruleId),
      eq(endpointMonitorRules.monitorId, monitorId),
      eq(endpointMonitorRules.orgId, orgId),
    ),
  });
}

export async function getMonitorRuleWithChildren(db: Db, orgId: string, ruleId: string) {
  return db.query.endpointMonitorRules.findFirst({
    where: and(eq(endpointMonitorRules.id, ruleId), eq(endpointMonitorRules.orgId, orgId)),
    with: { conditions: true, destinations: true },
  });
}

/** Creates the rule with its conditions and destinations. Undefined when the rule row could not be created. */
export async function createMonitorRule(
  db: Db,
  orgId: string,
  monitorId: string,
  data: {
    name: string;
    enabled: boolean;
    stopOnMatch: boolean;
    cooldownMinutes: number;
    conditions: RuleCondition[];
    destinations: RuleDestination[];
  },
) {
  const [rule] = await db
    .insert(endpointMonitorRules)
    .values({
      monitorId,
      orgId,
      name: data.name,
      enabled: data.enabled,
      stopOnMatch: data.stopOnMatch,
      cooldownMinutes: data.cooldownMinutes,
    })
    .returning();
  if (!rule) return undefined;
  const conditions = await db
    .insert(endpointMonitorRuleConditions)
    .values(data.conditions.map((cond) => ({ ...cond, ruleId: rule.id })))
    .returning();
  const destinations = await db
    .insert(endpointMonitorRuleDestinations)
    .values(data.destinations.map((dest) => ({ type: dest.type, config: dest.config, ruleId: rule.id })))
    .returning();
  return { rule, conditions, destinations };
}

export async function updateMonitorRule(db: Db, orgId: string, ruleId: string, changes: MonitorRuleChanges) {
  const [updated] = await db
    .update(endpointMonitorRules)
    .set(changes)
    .where(and(eq(endpointMonitorRules.id, ruleId), eq(endpointMonitorRules.orgId, orgId)))
    .returning();
  return updated;
}

/** Replaces the rule's conditions. The caller has checked the rule's organisation. */
export async function replaceRuleConditions(db: Db, ruleId: string, conditions: RuleCondition[]) {
  await db.delete(endpointMonitorRuleConditions).where(eq(endpointMonitorRuleConditions.ruleId, ruleId));
  await db.insert(endpointMonitorRuleConditions).values(conditions.map((cond) => ({ ...cond, ruleId })));
}

/** Replaces the rule's destinations. The caller has checked the rule's organisation. */
export async function replaceRuleDestinations(db: Db, ruleId: string, destinations: RuleDestination[]) {
  await db.delete(endpointMonitorRuleDestinations).where(eq(endpointMonitorRuleDestinations.ruleId, ruleId));
  await db
    .insert(endpointMonitorRuleDestinations)
    .values(destinations.map((dest) => ({ type: dest.type, config: dest.config, ruleId })));
}

export async function deleteMonitorRule(db: Db, orgId: string, ruleId: string) {
  await db
    .delete(endpointMonitorRules)
    .where(and(eq(endpointMonitorRules.id, ruleId), eq(endpointMonitorRules.orgId, orgId)));
}
