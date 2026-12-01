import { eq, and, inArray, sql } from 'drizzle-orm';
import { channels, channelHealth, channelSpaceAssignments } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Platform, ChannelEnv } from '../types/index.js';

export type NewChannel = {
  orgId: string;
  platformConnectionId: string;
  platform: Platform;
  externalId: string;
  name: string;
  env?: ChannelEnv;
  partnerId?: string;
};

export async function upsertChannel(db: Db, data: NewChannel) {
  const [row] = await db
    .insert(channels)
    .values(data)
    .onConflictDoUpdate({
      target: [channels.orgId, channels.platform, channels.externalId],
      set: { name: data.name },
    })
    .returning();
  if (!row) throw new Error('upsert returned no rows');
  return row;
}

export async function assignChannelToSpace(
  db: Db,
  channelId: string,
  spaceId: string,
  assignedBy: string,
  isPrimary = true,
) {
  const [row] = await db
    .insert(channelSpaceAssignments)
    .values({ channelId, spaceId, assignedBy, isPrimary })
    .onConflictDoUpdate({
      target: [channelSpaceAssignments.channelId, channelSpaceAssignments.spaceId],
      set: { isPrimary },
    })
    .returning();
  return row;
}

export async function getChannelsBySpace(db: Db, spaceId: string, orgId: string, env?: ChannelEnv) {
  const conditions = [
    eq(channelSpaceAssignments.spaceId, spaceId),
    eq(channels.orgId, orgId),
    ...(env ? [eq(channels.env, env)] : []),
  ];

  const rows = await db
    .select({ channel: channels })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .where(and(...conditions));

  return rows.map((r) => r.channel);
}

export async function getChannelsByOrg(db: Db, orgId: string) {
  return db.query.channels.findMany({
    where: eq(channels.orgId, orgId),
  });
}

export async function getChannelsByPlatformConnection(db: Db, platformConnectionId: string) {
  return db.query.channels.findMany({
    where: eq(channels.platformConnectionId, platformConnectionId),
  });
}

export async function upsertChannelHealth(db: Db, channelId: string, status: string) {
  await db
    .insert(channelHealth)
    .values({ channelId, status, lastCheckedAt: new Date() })
    .onConflictDoUpdate({
      target: channelHealth.channelId,
      set: {
        status,
        lastCheckedAt: new Date(),
        disconnectedAt: status === 'disconnected' ? new Date() : undefined,
      },
    });
}

/**
 * Every organisation's monitored channels with this external id on this platform. Inbound webhooks carry no
 * organisation, so the channel they name is the only thing that says whose message it is (ADR 0017,
 * cross-organisation queries). The caller must act only when exactly one organisation comes back.
 */
export async function findMonitoredChannelsAcrossOrgs(db: Db, platform: Platform, externalId: string) {
  return db.query.channels.findMany({
    where: and(eq(channels.platform, platform), eq(channels.externalId, externalId), eq(channels.monitor, true)),
    columns: { id: true, orgId: true, platformConnectionId: true },
  });
}

export async function countChannelsByEnv(db: Db, orgId: string, env: ChannelEnv): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.env, env)));
  return row?.n ?? 0;
}

/**
 * Cross-organisation: the first channel, in any organisation, whose external id is `externalId`. The email provider's
 * bounce webhook names only the address, so this can pick the wrong organisation when two share an address.
 */
export async function findChannelByExternalIdAcrossOrgs(db: Db, externalId: string) {
  return db.query.channels.findFirst({
    where: eq(channels.externalId, externalId),
    columns: { id: true, orgId: true },
  });
}

/** External ids of the organisation's live channels on one platform. */
export async function listLiveChannelExternalIds(db: Db, orgId: string, platform: Platform) {
  return db
    .select({ externalId: channels.externalId })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.platform, platform), eq(channels.env, 'live')));
}
