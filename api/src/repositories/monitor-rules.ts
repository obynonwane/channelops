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

/** Creates the rule with its conditions and destinations, all or nothing. Undefined when the rule row could not be created. */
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
  return db.transaction(async (tx) => {
    const [rule] = await tx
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
    const conditions = await tx
      .insert(endpointMonitorRuleConditions)
      .values(data.conditions.map((cond) => ({ ...cond, ruleId: rule.id })))
      .returning();
    const destinations = await tx
      .insert(endpointMonitorRuleDestinations)
      .values(data.destinations.map((dest) => ({ type: dest.type, config: dest.config, ruleId: rule.id })))
      .returning();
    return { rule, conditions, destinations };
  });
}

/**
 * Applies the changes to the rule and replaces its conditions and destinations when given, all or nothing.
 * Undefined when the rule is not in the organisation.
 */
export async function updateMonitorRule(
  db: Db,
  orgId: string,
  ruleId: string,
  data: {
    changes: MonitorRuleChanges;
    conditions?: RuleCondition[] | undefined;
    destinations?: RuleDestination[] | undefined;
  },
) {
  return db.transaction(async (tx) => {
    const where = and(eq(endpointMonitorRules.id, ruleId), eq(endpointMonitorRules.orgId, orgId));
    if (Object.keys(data.changes).length > 0) {
      const [updated] = await tx.update(endpointMonitorRules).set(data.changes).where(where).returning();
      if (!updated) return undefined;
    } else if (!(await tx.query.endpointMonitorRules.findFirst({ where }))) {
      return undefined;
    }
    if (data.conditions) {
      await tx.delete(endpointMonitorRuleConditions).where(eq(endpointMonitorRuleConditions.ruleId, ruleId));
      await tx.insert(endpointMonitorRuleConditions).values(data.conditions.map((cond) => ({ ...cond, ruleId })));
    }
    if (data.destinations) {
      await tx.delete(endpointMonitorRuleDestinations).where(eq(endpointMonitorRuleDestinations.ruleId, ruleId));
      await tx
        .insert(endpointMonitorRuleDestinations)
        .values(data.destinations.map((dest) => ({ type: dest.type, config: dest.config, ruleId })));
    }
    return true;
  });
}

export async function deleteMonitorRule(db: Db, orgId: string, ruleId: string) {
  await db
    .delete(endpointMonitorRules)
    .where(and(eq(endpointMonitorRules.id, ruleId), eq(endpointMonitorRules.orgId, orgId)));
}
