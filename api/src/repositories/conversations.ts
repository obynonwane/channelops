import { and, count, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { channels, monitoredMessages, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import type { PageCursor } from '../lib/paging.js';
import { channelInScope } from './space-channels.js';

export type ConversationFilter = {
  status?: string | undefined;
  type?: string | undefined;
  held: boolean;
  scope: SpaceScope;
};

function listConditions(db: Db, orgId: string, filter: ConversationFilter) {
  const { status, type, held, scope } = filter;
  return and(
    eq(monitoredMessages.orgId, orgId),
    channelInScope(db, monitoredMessages.channelId, scope),
    // Held queue: confidence < 50 OR classification null (pending manual review)
    ...(held
      ? [or(lt(monitoredMessages.confidence, 50), isNull(monitoredMessages.classification))]
      : [
          // A partner's message is stored as pending until someone resolves it, so the Open tab matches pending and reopened ones.
          ...(status && status !== 'all'
            ? [
                status === 'open'
                  ? inArray(monitoredMessages.status, ['pending', 'open'])
                  : eq(monitoredMessages.status, status),
              ]
            : []),
          ...(type && type !== 'all' ? [eq(monitoredMessages.classification, type)] : []),
        ]),
  );
}

const receivedText = sql<string>`${monitoredMessages.receivedAt}::text`;

/** One keyset page of conversations, newest message first; the total is counted on the first page only. */
export async function listConversationsPage(
  db: Db,
  orgId: string,
  filter: ConversationFilter,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const matching = listConditions(db, orgId, filter);
  const after = page.after
    ? sql`(${monitoredMessages.receivedAt}, ${monitoredMessages.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, totals] = await Promise.all([
    db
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
        sortKey: receivedText,
      })
      .from(monitoredMessages)
      .leftJoin(channels, eq(channels.id, monitoredMessages.channelId))
      .leftJoin(users, eq(users.id, monitoredMessages.assigneeId))
      .where(and(matching, after))
      .orderBy(desc(monitoredMessages.receivedAt), desc(monitoredMessages.id))
      .limit(page.limit + 1),
    page.after ? Promise.resolve(undefined) : db.select({ n: count() }).from(monitoredMessages).where(matching),
  ]);
  return { rows, total: totals?.[0]?.n };
}

export async function getConversation(db: Db, orgId: string, id: string, scope: SpaceScope) {
  const row = await db.query.monitoredMessages.findFirst({
    where: and(
      eq(monitoredMessages.id, id),
      eq(monitoredMessages.orgId, orgId),
      channelInScope(db, monitoredMessages.channelId, scope),
    ),
  });
  if (!row) return undefined;
  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, row.channelId), eq(channels.orgId, orgId)),
    columns: { name: true, platform: true },
  });
  return { ...row, channelName: channel?.name ?? null, channelPlatform: channel?.platform ?? null };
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

export async function appendInternalNote(
  db: Db,
  orgId: string,
  id: string,
  note: { userId: string; note: string; createdAt: string },
) {
  const [row] = await db
    .update(monitoredMessages)
    .set({
      internalNotes: sql`coalesce(${monitoredMessages.internalNotes}, '[]'::jsonb) || ${JSON.stringify([note])}::jsonb`,
    })
    .where(and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)))
    .returning();
  return row;
}

/** Cross-organisation: a ticket-system comment names only the conversation id, and the reply goes out under that conversation's own organisation. */
export async function getConversationAcrossOrgs(db: Db, id: string) {
  return db.query.monitoredMessages.findFirst({ where: eq(monitoredMessages.id, id) });
}
