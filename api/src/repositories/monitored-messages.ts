import { and, eq } from 'drizzle-orm';
import { monitoredMessages } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewMonitoredMessage = typeof monitoredMessages.$inferInsert;

/**
 * Stores a message, or says it was already stored for that channel with that external id. The caller that gets a row
 * back is the only one that goes on to sort and pay for it.
 */
export async function claimMonitoredMessage(db: Db, values: NewMonitoredMessage) {
  const [row] = await db.insert(monitoredMessages).values(values).onConflictDoNothing().returning();
  return row ?? null;
}

export async function finishMonitoredMessage(
  db: Db,
  orgId: string,
  id: string,
  sorted: Pick<NewMonitoredMessage, 'classification' | 'confidence' | 'priority' | 'status'>,
) {
  await db
    .update(monitoredMessages)
    .set(sorted)
    .where(and(eq(monitoredMessages.orgId, orgId), eq(monitoredMessages.id, id)));
}

export async function dropMonitoredMessage(db: Db, orgId: string, id: string) {
  await db.delete(monitoredMessages).where(and(eq(monitoredMessages.orgId, orgId), eq(monitoredMessages.id, id)));
}

export async function findMonitoredMessageByExternalId(
  db: Db,
  orgId: string,
  channelId: string,
  externalMsgId: string,
) {
  return (
    (await db.query.monitoredMessages.findFirst({
      where: and(
        eq(monitoredMessages.orgId, orgId),
        eq(monitoredMessages.channelId, channelId),
        eq(monitoredMessages.externalMsgId, externalMsgId),
      ),
    })) ?? null
  );
}
