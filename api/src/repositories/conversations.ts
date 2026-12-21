import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import { channels, monitoredMessages, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import { channelInScope } from './space-channels.js';

export type ConversationFilter = {
  status?: string | undefined;
  type?: string | undefined;
  held: boolean;
  scope: SpaceScope;
};

export async function listConversations(db: Db, orgId: string, filter: ConversationFilter) {
  const { status, type, held, scope } = filter;
  return db
    .select({
      id: monitoredMessages.id,
      channelId: monitoredMessages.channelId,
      channelName: channels.name,
      channelPlatform: channels.platform,
      senderId: monitoredMessages.senderId,
      senderName: monitoredMessages.senderName,
      body: monitoredMessages.body,
      classification: monitoredMessages.classification,
      confidence: monitoredMessages.confidence,
      status: monitoredMessages.status,
      priority: monitoredMessages.priority,
      assigneeId: monitoredMessages.assigneeId,
      assigneeName: users.name,
      receivedAt: monitoredMessages.receivedAt,
      resolvedAt: monitoredMessages.resolvedAt,
    })
    .from(monitoredMessages)
    .leftJoin(channels, eq(channels.id, monitoredMessages.channelId))
    .leftJoin(users, eq(users.id, monitoredMessages.assigneeId))
    .where(
      and(
        eq(monitoredMessages.orgId, orgId),
        channelInScope(db, monitoredMessages.channelId, scope),
        // Held queue: confidence < 50 OR classification null (pending manual review)
        ...(held
          ? [or(lt(monitoredMessages.confidence, 50), isNull(monitoredMessages.classification))]
          : [
              ...(status && status !== 'all' ? [eq(monitoredMessages.status, status)] : []),
              ...(type && type !== 'all' ? [eq(monitoredMessages.classification, type)] : []),
            ]),
      ),
    )
    .orderBy(desc(monitoredMessages.receivedAt))
    .limit(100);
}

export async function getConversation(db: Db, orgId: string, id: string, scope: SpaceScope) {
  return db.query.monitoredMessages.findFirst({
    where: and(
      eq(monitoredMessages.id, id),
      eq(monitoredMessages.orgId, orgId),
      channelInScope(db, monitoredMessages.channelId, scope),
    ),
  });
}

export async function updateConversation(
  db: Db,
  orgId: string,
  id: string,
  changes: Partial<typeof monitoredMessages.$inferInsert>,
) {
  const [row] = await db
    .update(monitoredMessages)
    .set(changes)
    .where(and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)))
    .returning();
  return row;
}

/** Cross-organisation: a ticket-system comment names only the conversation id, and the reply goes out under that conversation's own organisation. */
export async function getConversationAcrossOrgs(db: Db, id: string) {
  return db.query.monitoredMessages.findFirst({ where: eq(monitoredMessages.id, id) });
}
