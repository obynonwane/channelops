import { and, asc, eq, gt, gte, ilike, inArray, or, sql, desc } from 'drizzle-orm';
import {
  announcements,
  audiences,
  channelAudiences,
  channelSpaceAssignments,
  channels,
  deliveryLog,
  platformConnections,
} from '../db/index.js';
import type { Db } from '../db/index.js';
import type { ChannelEnv } from '../types/index.js';
import { assignLooseChannelsToOnlySpace, channelInUse, workspaceNameColumn } from './channels.js';
import { audiencesOfChannels } from './audiences.js';

export type PickFilter = {
  q?: string | undefined;
  audienceId?: string | undefined;
  platform?: string | undefined;
  env: ChannelEnv;
};

export type PickCursor = { name: string; id: string };

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

function inSpace(orgId: string, spaceId: string, env: ChannelEnv) {
  return and(
    eq(channelSpaceAssignments.spaceId, spaceId),
    eq(channels.orgId, orgId),
    eq(channels.env, env),
    channelInUse,
  );
}

function matching(orgId: string, spaceId: string, filter: PickFilter) {
  const conditions = [inSpace(orgId, spaceId, filter.env)];
  const q = filter.q?.trim();
  if (q) {
    const like = `%${escapeLike(q)}%`;
    conditions.push(
      or(ilike(channels.name, like), ilike(platformConnections.name, like), ilike(channels.platform, like)),
    );
  }
  if (filter.platform) conditions.push(eq(channels.platform, filter.platform));
  if (filter.audienceId) {
    conditions.push(
      inArray(
        channels.id,
        sql`(select ${channelAudiences.channelId} from ${channelAudiences} where ${channelAudiences.audienceId} = ${filter.audienceId})`,
      ),
    );
  }
  return and(...conditions);
}

function pickBase(db: Db) {
  return db
    .select({
      id: channels.id,
      name: channels.name,
      sortName: sql<string>`lower(${channels.name})`,
      platform: channels.platform,
      workspaceName: workspaceNameColumn,
    })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .leftJoin(
      platformConnections,
      and(eq(platformConnections.id, channels.platformConnectionId), eq(platformConnections.orgId, channels.orgId)),
    );
}

/** Channels of a Space in name order (then id), one keyset page at a time, with the audiences of each. */
export async function pickChannels(
  db: Db,
  orgId: string,
  spaceId: string,
  filter: PickFilter,
  page: { limit: number; after?: PickCursor | undefined },
) {
  await assignLooseChannelsToOnlySpace(db, orgId, spaceId);
  const where = matching(orgId, spaceId, filter);
  const lowerName = sql`lower(${channels.name})`;
  const after = page.after;
  const afterCondition = after
    ? or(gt(lowerName, after.name), and(eq(lowerName, after.name), gt(channels.id, after.id)))
    : undefined;
  const rows = await pickBase(db)
    .where(and(where, afterCondition))
    .orderBy(asc(lowerName), asc(channels.id))
    .limit(page.limit + 1);
  const [counted] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .leftJoin(
      platformConnections,
      and(eq(platformConnections.id, channels.platformConnectionId), eq(platformConnections.orgId, channels.orgId)),
    )
    .where(where);
  const pageRows = rows.slice(0, page.limit);
  const byChannel = await audiencesOfChannels(
    db,
    orgId,
    pageRows.map((r) => r.id),
    spaceId,
  );
  return {
    channels: pageRows.map((r) => ({ ...r, audiences: byChannel.get(r.id) ?? [] })),
    total: counted?.n ?? 0,
    hasMore: rows.length > page.limit,
  };
}

export async function summariseChannels(db: Db, orgId: string, spaceId: string, env: ChannelEnv) {
  await assignLooseChannelsToOnlySpace(db, orgId, spaceId);
  const rows = await db
    .select({ platform: channels.platform, n: sql<number>`count(*)::int` })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .where(inSpace(orgId, spaceId, env))
    .groupBy(channels.platform)
    .orderBy(asc(channels.platform));
  const audienceRows = await db
    .select({ id: audiences.id, name: audiences.name, channelCount: sql<number>`count(*)::int` })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .innerJoin(channelAudiences, eq(channelAudiences.channelId, channels.id))
    .innerJoin(audiences, and(eq(audiences.id, channelAudiences.audienceId), eq(audiences.orgId, orgId)))
    .where(inSpace(orgId, spaceId, env))
    .groupBy(audiences.id, audiences.name)
    .orderBy(asc(sql`lower(${audiences.name})`));
  return {
    total: rows.reduce((sum, r) => sum + r.n, 0),
    platforms: rows.map((r) => r.platform),
    audiences: audienceRows,
  };
}

/** Channels this Space sent to since `since`, the most recent send first, one row per channel. */
export async function recentChannels(
  db: Db,
  orgId: string,
  spaceId: string,
  env: ChannelEnv,
  options: { since: Date; limit: number },
) {
  const lastSent = sql<Date>`max(${deliveryLog.sentAt})`;
  return db
    .select({ id: channels.id, name: channels.name, platform: channels.platform, lastSent })
    .from(deliveryLog)
    .innerJoin(announcements, eq(announcements.id, deliveryLog.announcementId))
    .innerJoin(channels, eq(channels.id, deliveryLog.channelId))
    .innerJoin(
      channelSpaceAssignments,
      and(eq(channelSpaceAssignments.channelId, channels.id), eq(channelSpaceAssignments.spaceId, spaceId)),
    )
    .where(
      and(
        eq(announcements.orgId, orgId),
        eq(announcements.spaceId, spaceId),
        gte(deliveryLog.sentAt, options.since),
        inSpace(orgId, spaceId, env),
      ),
    )
    .groupBy(channels.id, channels.name, channels.platform)
    .orderBy(desc(lastSent), asc(channels.id))
    .limit(options.limit);
}

/** Every live channel of a Space with the ids of its audiences, for the one-from-each-audience rule. */
export async function channelsWithAudienceIds(db: Db, orgId: string, spaceId: string, env: ChannelEnv) {
  await assignLooseChannelsToOnlySpace(db, orgId, spaceId);
  const rows = await db
    .select({ id: channels.id, name: channels.name, audienceId: channelAudiences.audienceId })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .innerJoin(channelAudiences, eq(channelAudiences.channelId, channels.id))
    .where(inSpace(orgId, spaceId, env))
    .orderBy(asc(sql`lower(${channels.name})`), asc(channels.id));
  const byChannel = new Map<string, { id: string; name: string; audienceIds: string[] }>();
  for (const r of rows) {
    const entry = byChannel.get(r.id) ?? { id: r.id, name: r.name, audienceIds: [] };
    entry.audienceIds.push(r.audienceId);
    byChannel.set(r.id, entry);
  }
  return [...byChannel.values()];
}
