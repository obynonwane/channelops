import { and, asc, eq, exists, inArray, ilike, or, sql } from 'drizzle-orm';
import {
  channelAudiences,
  channelConnections,
  channelHealth,
  channelSpaceAssignments,
  channels,
  platformConnections,
} from '../db/index.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';
import { audiencesOfChannels } from './audiences.js';
import { channelInUse, healthColumns, withHealth, workspaceNameColumn } from './channels.js';

export type ChannelListFilter = {
  scope: SpaceScope;
  q?: string | undefined;
  audienceId?: string | undefined;
  platform?: string | undefined;
  connectionId?: string | undefined;
  status?: 'connected' | 'disconnected' | undefined;
};

const healthStatus = sql<string>`coalesce(${channelHealth.status}, 'connected')`;

function matching(orgId: string, filter: ChannelListFilter) {
  const conditions = [eq(channels.orgId, orgId), channelInUse];
  if (filter.scope) {
    conditions.push(
      inArray(
        channels.id,
        sql`(select ${channelSpaceAssignments.channelId} from ${channelSpaceAssignments} where ${inArray(channelSpaceAssignments.spaceId, filter.scope.spaceIds)})`,
      ),
    );
  }
  const q = filter.q?.trim();
  if (q) {
    const like = `%${escapeLike(q)}%`;
    const name = or(ilike(channels.name, like), ilike(platformConnections.name, like), ilike(channels.platform, like));
    if (name) conditions.push(name);
  }
  if (filter.platform) conditions.push(eq(channels.platform, filter.platform));
  if (filter.connectionId) {
    conditions.push(
      or(
        eq(channels.platformConnectionId, filter.connectionId),
        exists(
          sql`(select 1 from ${channelConnections} where ${channelConnections.channelId} = ${channels.id} and ${channelConnections.connectionId} = ${filter.connectionId} and ${channelConnections.orgId} = ${orgId})`,
        ),
      )!,
    );
  }
  if (filter.status === 'disconnected') conditions.push(sql`${healthStatus} = 'disconnected'`);
  if (filter.status === 'connected') conditions.push(sql`${healthStatus} <> 'disconnected'`);
  if (filter.audienceId) {
    conditions.push(
      exists(
        sql`(select 1 from ${channelAudiences} where ${channelAudiences.channelId} = ${channels.id} and ${channelAudiences.audienceId} = ${filter.audienceId})`,
      ),
    );
  }
  return and(...conditions);
}

const sortName = sql<string>`lower(${channels.name})`;

function base(db: Db) {
  return db
    .select({ channel: channels, workspaceName: workspaceNameColumn, sortName, ...healthColumns() })
    .from(channels)
    .leftJoin(
      platformConnections,
      and(eq(platformConnections.id, channels.platformConnectionId), eq(platformConnections.orgId, channels.orgId)),
    )
    .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id));
}

/** One keyset page of channels in name order, with health and audiences. The total is counted on the first page only. */
export async function listChannelsPage(
  db: Db,
  orgId: string,
  filter: ChannelListFilter,
  page: { limit: number; after?: PageCursor | undefined },
) {
  if (filter.scope && filter.scope.spaceIds.length === 0) return { rows: [], total: page.after ? undefined : 0 };
  const where = matching(orgId, filter);
  const after = page.after ? sql`(${sortName}, ${channels.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;

  const [found, totals] = await Promise.all([
    base(db)
      .where(and(where, after))
      .orderBy(asc(sortName), asc(channels.id))
      .limit(page.limit + 1),
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(channels)
          .leftJoin(
            platformConnections,
            and(
              eq(platformConnections.id, channels.platformConnectionId),
              eq(platformConnections.orgId, channels.orgId),
            ),
          )
          .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
          .where(where),
  ]);

  const shown = found.slice(0, page.limit);
  const byChannel = await audiencesOfChannels(
    db,
    orgId,
    shown.map((r) => r.channel.id),
    filter.scope?.spaceIds,
  );
  const rows = found.map(({ channel, workspaceName, sortName: sortKey, ...health }, i) => ({
    ...channel,
    workspaceName,
    sortKey,
    ...withHealth(health),
    audiences: i < page.limit ? (byChannel.get(channel.id) ?? []) : [],
  }));
  return { rows, total: totals?.[0]?.n };
}

/** How many channels each platform has and how many of them are disconnected, for the Dashboard. */
export async function channelHealthSummary(db: Db, orgId: string, scope: SpaceScope) {
  if (scope && scope.spaceIds.length === 0) return [];
  const where = matching(orgId, { scope });
  return db
    .select({
      platform: channels.platform,
      total: sql<number>`count(*)::int`,
      disconnected: sql<number>`count(*) filter (where ${healthStatus} = 'disconnected')::int`,
    })
    .from(channels)
    .leftJoin(
      platformConnections,
      and(eq(platformConnections.id, channels.platformConnectionId), eq(platformConnections.orgId, channels.orgId)),
    )
    .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
    .where(where)
    .groupBy(channels.platform)
    .orderBy(asc(channels.platform));
}
