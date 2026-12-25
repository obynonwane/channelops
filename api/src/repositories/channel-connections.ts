import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { channelConnections, channelHealth, channels } from '../db/index.js';
import type { DbOrTx } from '../db/index.js';

export type Presence = 'present' | 'absent' | 'unknown';

export async function linkChannelToConnection(
  db: DbOrTx,
  link: { orgId: string; channelId: string; connectionId: string; presence?: Presence },
) {
  await db
    .insert(channelConnections)
    .values({ ...link, presence: link.presence ?? 'present', checkedAt: new Date() })
    .onConflictDoUpdate({
      target: [channelConnections.channelId, channelConnections.connectionId],
      set: { presence: link.presence ?? 'present', checkedAt: new Date() },
    });
}

/** A "could not check" answer says nothing, so it never replaces what is already known. */
export async function setPresence(
  db: DbOrTx,
  orgId: string,
  results: Array<{ channelId: string; connectionId: string; presence: Presence }>,
) {
  const now = new Date();
  for (const r of results.filter((x) => x.presence !== 'unknown')) {
    await db
      .insert(channelConnections)
      .values({ orgId, channelId: r.channelId, connectionId: r.connectionId, presence: r.presence, checkedAt: now })
      .onConflictDoUpdate({
        target: [channelConnections.channelId, channelConnections.connectionId],
        set: { presence: r.presence, checkedAt: now },
      });
  }
}

export async function linksOfPairs(db: DbOrTx, orgId: string, channelIds: string[], connectionIds: string[]) {
  if (channelIds.length === 0 || connectionIds.length === 0) return [];
  return db
    .select()
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.orgId, orgId),
        inArray(channelConnections.channelId, channelIds),
        inArray(channelConnections.connectionId, connectionIds),
      ),
    );
}

export async function linksOfChannels(db: DbOrTx, orgId: string, channelIds: string[]) {
  if (channelIds.length === 0) return [];
  return db
    .select()
    .from(channelConnections)
    .where(and(eq(channelConnections.orgId, orgId), inArray(channelConnections.channelId, channelIds)));
}

/** Channels in use whose home is this connection and that no other bot or app is known to be in. */
export async function channelsOnlyReachedBy(db: DbOrTx, orgId: string, connectionId: string, limit: number) {
  const others = sql`exists (
    select 1 from ${channelConnections} cc
    where cc.channel_id = ${channels.id} and cc.connection_id <> ${connectionId} and cc.presence <> 'absent'
  )`;
  const where = and(
    eq(channels.orgId, orgId),
    eq(channels.platformConnectionId, connectionId),
    isNull(channels.removedAt),
    sql`not ${others}`,
  );
  const [rows, total] = await Promise.all([
    db.select({ id: channels.id, name: channels.name }).from(channels).where(where).limit(limit),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(channels)
      .where(where),
  ]);
  return { channels: rows, total: total[0]?.n ?? 0 };
}

/** Moves a channel's home to another bot or app that is in it. Returns how many channels moved. */
export async function rehomeChannelsFrom(db: DbOrTx, orgId: string, connectionId: string) {
  const moved = await db.execute(sql`
    update ${channels} c set platform_connection_id = (
      select cc.connection_id from ${channelConnections} cc
      join platform_connections pc on pc.id = cc.connection_id and pc.status not in ('disconnected', 'deleted')
      where cc.channel_id = c.id and cc.connection_id <> ${connectionId} and cc.presence <> 'absent'
      order by cc.presence = 'present' desc, cc.checked_at desc nulls last limit 1
    )
    where c.org_id = ${orgId} and c.platform_connection_id = ${connectionId} and c.removed_at is null
      and exists (
        select 1 from ${channelConnections} cc
        join platform_connections pc on pc.id = cc.connection_id and pc.status not in ('disconnected', 'deleted')
        where cc.channel_id = c.id and cc.connection_id <> ${connectionId} and cc.presence <> 'absent'
      )
  `);
  return moved.count;
}

export async function removeChannelsOnlyHome(db: DbOrTx, orgId: string, connectionId: string) {
  await db
    .update(channels)
    .set({ removedAt: new Date() })
    .where(and(eq(channels.orgId, orgId), eq(channels.platformConnectionId, connectionId), isNull(channels.removedAt)));
}

export async function deleteLinksOf(db: DbOrTx, orgId: string, connectionId: string) {
  await db
    .delete(channelConnections)
    .where(and(eq(channelConnections.orgId, orgId), eq(channelConnections.connectionId, connectionId)));
}

export type ConnectionChannelStats = { total: number; needsAttention: number };

/** Live channels per connection, and how many are disconnected or paused after repeated failures. */
export async function channelStatsByConnection(db: DbOrTx, orgId: string, connectionIds: string[]) {
  const counts = new Map<string, ConnectionChannelStats>();
  if (connectionIds.length === 0) return counts;
  const rows = await db
    .select({
      connectionId: channelConnections.connectionId,
      total: sql<number>`count(*)::int`,
      needsAttention: sql<number>`(count(*) filter (where ${channelHealth.status} = 'disconnected' or ${channelHealth.circuitOpen}))::int`,
    })
    .from(channelConnections)
    .innerJoin(channels, eq(channels.id, channelConnections.channelId))
    .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
    .where(
      and(
        eq(channelConnections.orgId, orgId),
        inArray(channelConnections.connectionId, connectionIds),
        ne(channelConnections.presence, 'absent'),
        isNull(channels.removedAt),
      ),
    )
    .groupBy(channelConnections.connectionId);
  for (const r of rows) counts.set(r.connectionId, { total: r.total, needsAttention: r.needsAttention });
  return counts;
}
