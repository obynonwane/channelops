import { and, asc, eq, gt, ilike, inArray, sql } from 'drizzle-orm';
import { channelHealth, channels } from '../db/index.js';
import type { Db } from '../db/index.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';
import { channelInUse, healthColumns, withHealth } from './channels.js';

/** One keyset page of the channels added under one connection, in name order. The total is counted on the first page only. */
export async function listConnectionChannelsPage(
  db: Db,
  orgId: string,
  connectionId: string,
  page: { limit: number; after?: PageCursor | undefined; q?: string | undefined; countTotal?: boolean },
) {
  const conditions = [eq(channels.orgId, orgId), eq(channels.platformConnectionId, connectionId), channelInUse];
  const q = page.q?.trim();
  if (q) conditions.push(ilike(channels.name, `%${escapeLike(q)}%`));
  const where = and(...conditions);
  const sortName = sql<string>`lower(${channels.name})`;
  const after = page.after ? sql`(${sortName}, ${channels.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: channels.id,
        name: channels.name,
        env: channels.env,
        externalId: channels.externalId,
        isShared: channels.isShared,
        ...healthColumns(),
        sortKey: sortName,
      })
      .from(channels)
      .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
      .where(and(where, after))
      .orderBy(asc(sortName), asc(channels.id))
      .limit(page.limit + 1),
    page.after || page.countTotal === false
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(channels)
          .where(where),
  ]);
  return { rows: rows.map(withHealth), total: totals?.[0]?.n };
}

/** How many live channels each of these connections has. */
export async function countChannelsByConnection(db: Db, orgId: string, connectionIds: string[]) {
  if (connectionIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ connectionId: channels.platformConnectionId, n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), inArray(channels.platformConnectionId, connectionIds), channelInUse))
    .groupBy(channels.platformConnectionId);
  return new Map(rows.map((row) => [row.connectionId, row.n]));
}

/** The platform ids of a connection's live channels, one batch after `afterExternalId`, for work that has to visit every channel. */
export async function listConnectionExternalIdsBatch(
  db: Db,
  orgId: string,
  connectionId: string,
  batch: { limit: number; afterExternalId?: string | undefined },
) {
  const conditions = [eq(channels.orgId, orgId), eq(channels.platformConnectionId, connectionId), channelInUse];
  if (batch.afterExternalId !== undefined) conditions.push(gt(channels.externalId, batch.afterExternalId));
  const rows = await db
    .select({ externalId: channels.externalId })
    .from(channels)
    .where(and(...conditions))
    .orderBy(asc(channels.externalId))
    .limit(batch.limit);
  return rows.map((row) => row.externalId);
}

/** Which of these platform ids are already added under the connection. */
export async function findAddedExternalIds(db: Db, orgId: string, connectionId: string, externalIds: string[]) {
  if (externalIds.length === 0) return [];
  const rows = await db
    .select({ externalId: channels.externalId })
    .from(channels)
    .where(
      and(
        eq(channels.orgId, orgId),
        eq(channels.platformConnectionId, connectionId),
        inArray(channels.externalId, externalIds),
        channelInUse,
      ),
    );
  return rows.map((row) => row.externalId);
}
