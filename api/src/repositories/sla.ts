import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { monitoredMessages, slaBreaches, slaConfigs } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import { channelInScope } from './space-channels.js';

export type NewSlaConfig = Omit<typeof slaConfigs.$inferInsert, 'orgId'>;
export type SlaConfigChanges = { [K in keyof NewSlaConfig]?: NewSlaConfig[K] | undefined };

export async function listSlaConfigs(db: Db, orgId: string) {
  return db.select().from(slaConfigs).where(eq(slaConfigs.orgId, orgId)).orderBy(desc(slaConfigs.createdAt));
}

export async function createSlaConfig(db: Db, orgId: string, data: NewSlaConfig) {
  const [row] = await db
    .insert(slaConfigs)
    .values({ orgId, ...data })
    .returning();
  return row;
}

export async function getSlaConfig(db: Db, orgId: string, id: string) {
  return db.query.slaConfigs.findFirst({ where: and(eq(slaConfigs.id, id), eq(slaConfigs.orgId, orgId)) });
}

export async function updateSlaConfig(db: Db, orgId: string, id: string, data: SlaConfigChanges) {
  const [updated] = await db
    .update(slaConfigs)
    .set(data)
    .where(and(eq(slaConfigs.id, id), eq(slaConfigs.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteSlaConfig(db: Db, orgId: string, id: string) {
  await db.delete(slaConfigs).where(and(eq(slaConfigs.id, id), eq(slaConfigs.orgId, orgId)));
}

export async function listSlaBreaches(
  db: Db,
  orgId: string,
  filter: { from?: Date; to?: Date; conversationId?: string; scope: SpaceScope },
) {
  const conditions = [eq(slaBreaches.orgId, orgId)];
  if (filter.scope) {
    const visible = db
      .select({ id: monitoredMessages.id })
      .from(monitoredMessages)
      .where(and(eq(monitoredMessages.orgId, orgId), channelInScope(db, monitoredMessages.channelId, filter.scope)));
    conditions.push(inArray(slaBreaches.conversationId, visible));
  }
  if (filter.from) conditions.push(gte(slaBreaches.breachedAt, filter.from));
  if (filter.to) conditions.push(lte(slaBreaches.breachedAt, filter.to));
  if (filter.conversationId) conditions.push(eq(slaBreaches.conversationId, filter.conversationId));
  return db
    .select()
    .from(slaBreaches)
    .where(and(...conditions))
    .orderBy(desc(slaBreaches.breachedAt))
    .limit(100);
}
