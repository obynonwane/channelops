import { and, asc, eq } from 'drizzle-orm';
import { routingRules } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewRoutingRule = Omit<typeof routingRules.$inferInsert, 'orgId'>;

export async function listRoutingRules(db: Db, orgId: string) {
  return db
    .select()
    .from(routingRules)
    .where(eq(routingRules.orgId, orgId))
    .orderBy(asc(routingRules.sortOrder), asc(routingRules.createdAt));
}

export async function createRoutingRule(db: Db, orgId: string, data: NewRoutingRule) {
  const [created] = await db
    .insert(routingRules)
    .values({ orgId, ...data })
    .returning();
  return created;
}

export async function createRoutingRules(db: Db, orgId: string, rules: NewRoutingRule[]) {
  return db
    .insert(routingRules)
    .values(rules.map((rule) => ({ orgId, ...rule })))
    .returning();
}

export async function getRoutingRule(db: Db, orgId: string, id: string) {
  return db.query.routingRules.findFirst({ where: and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)) });
}

export async function updateRoutingRule(db: Db, orgId: string, id: string, data: Partial<NewRoutingRule>) {
  const [updated] = await db
    .update(routingRules)
    .set({ ...data, updatedAt: new Date() })
    .where(and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)))
    .returning();
  return updated;
}

/** Returns whether a rule was deleted. */
export async function deleteRoutingRule(db: Db, orgId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(routingRules)
    .where(and(eq(routingRules.id, id), eq(routingRules.orgId, orgId)))
    .returning();
  return deleted.length > 0;
}
