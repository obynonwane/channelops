import { and, eq } from 'drizzle-orm';
import { agentTriggerRules } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewAgentTrigger = Omit<typeof agentTriggerRules.$inferInsert, 'orgId'>;

/** Cross-organisation: the public webhook is identified by the trigger id alone, then checked against the trigger's secret. */
export async function findAgentTriggerByIdAcrossOrgs(db: Db, id: string) {
  const [trigger] = await db.select().from(agentTriggerRules).where(eq(agentTriggerRules.id, id));
  return trigger;
}

export async function getAgentTrigger(db: Db, orgId: string, id: string) {
  const [trigger] = await db
    .select()
    .from(agentTriggerRules)
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)));
  return trigger;
}

export async function listAgentTriggers(db: Db, orgId: string) {
  return db
    .select()
    .from(agentTriggerRules)
    .where(eq(agentTriggerRules.orgId, orgId))
    .orderBy(agentTriggerRules.createdAt);
}

export async function createAgentTrigger(db: Db, orgId: string, data: NewAgentTrigger) {
  const [created] = await db
    .insert(agentTriggerRules)
    .values({ orgId, ...data })
    .returning();
  return created;
}

export async function setAgentTriggerWebhookUrl(db: Db, orgId: string, id: string, webhookUrl: string) {
  const [updated] = await db
    .update(agentTriggerRules)
    .set({ webhookUrl })
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)))
    .returning();
  return updated;
}

export async function updateAgentTrigger(
  db: Db,
  orgId: string,
  id: string,
  changes: { name?: string; autoApprove?: boolean },
) {
  const [updated] = await db
    .update(agentTriggerRules)
    .set(changes)
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteAgentTrigger(db: Db, orgId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(agentTriggerRules)
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)))
    .returning();
  return deleted.length > 0;
}

export async function markAgentTriggerFired(db: Db, orgId: string, id: string) {
  await db
    .update(agentTriggerRules)
    .set({ lastFiredAt: new Date() })
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)));
}
