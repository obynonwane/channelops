import { eq, and, inArray, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import { channels, channelHealth, channelSpaceAssignments, platformConnections, spaces } from '../db/index.js';
import { linkChannelToConnection } from './channel-connections.js';
import {
  addChannelAudiences,
  channelHasAudience,
  PICK_AUDIENCE,
  audiencesOfChannels,
  countAudiencesInSpace,
  countOwnedAudiences,
} from './audiences.js';
import type { Db, DbOrTx } from '../db/index.js';
import type { Platform, ChannelEnv } from '../types/index.js';

export type NewChannel = {
  orgId: string;
  platformConnectionId: string;
  platform: Platform;
  externalId: string;
  name: string;
  env?: ChannelEnv;
  partnerId?: string;
  isShared?: boolean;
  kind?: string;
};

/** A channel the organisation removed keeps its row, for its delivery history, but is left out of every list and send. */
export const channelInUse = isNull(channels.removedAt);

/** The name of the workspace or server a channel lives in. A Discord webhook is named after the webhook, not the server. */
export const workspaceNameColumn = sql<
  string | null
>`case when ${platformConnections.platform} = 'discord' and coalesce(${platformConnections.meta}->>'mode', '') <> 'bot' then null else ${platformConnections.name} end`;

export type SpacePlacement = { spaceId: string; assignedBy: string } | { spaceId?: undefined; assignedBy?: undefined };

/** Without a Space the audiences only have to belong to the organisation. */
async function audiencesFitSpace(tx: DbOrTx, orgId: string, spaceId: string | undefined, ids: string[]) {
  if (spaceId) return (await countAudiencesInSpace(tx, { orgId, spaceId }, ids)) === ids.length;
  return (await countOwnedAudiences(tx, orgId, ids)) === ids.length;
}

/** The person's choice for this channel cannot be applied; the message is fit to show them. */
export class ChannelChoiceError extends Error {}

async function settleAudiences(
  tx: DbOrTx,
  row: { id: string; orgId: string; env: string },
  {
    requestedEnv,
    audienceIds,
    spaceId,
  }: { requestedEnv: string | undefined; audienceIds: string[]; spaceId?: string | undefined },
) {
  if (requestedEnv !== undefined && row.env !== requestedEnv) {
    throw new ChannelChoiceError(`That channel is already added as ${row.env}. Change it from the Channels page.`);
  }
  if (await channelHasAudience(tx, row.orgId, row.id, spaceId)) return;
  if (audienceIds.length > 0) await addChannelAudiences(tx, row.id, audienceIds);
  else if (row.env !== 'test') throw new ChannelChoiceError(PICK_AUDIENCE);
}

/** Links the channel to its audiences in the same transaction. A live channel needs at least one; a test channel may have none (ADR 0032). One that already has some keeps them. A request that names audiences is an explicit add, and it must not disagree with the Live or Test the channel already has, unless `keepEnv` says a bulk sync should leave it alone. */
export async function upsertChannel(
  db: Db,
  data: NewChannel,
  options: SpacePlacement & { revive?: boolean; audienceIds?: string[]; keepEnv?: boolean } = {},
) {
  const audienceIds = [...new Set(options.audienceIds ?? [])];
  return db.transaction(async (tx) => {
    if (!(await audiencesFitSpace(tx, data.orgId, options.spaceId, audienceIds))) {
      throw new Error('That audience does not belong to this Space');
    }
    const [row] = await tx
      .insert(channels)
      .values(data)
      .onConflictDoUpdate({
        target: [channels.orgId, channels.platform, channels.externalId],
        set: {
          name: data.name,
          platformConnectionId: data.platformConnectionId,
          ...(options.revive && { removedAt: null }),
          ...(data.isShared !== undefined && { isShared: data.isShared }),
          ...(data.kind != null && { kind: data.kind }),
        },
      })
      .returning();
    if (!row) throw new Error('upsert returned no rows');
    await linkChannelToConnection(tx, { orgId: data.orgId, channelId: row.id, connectionId: row.platformConnectionId });
    await tx
      .update(channelHealth)
      .set({ status: 'connected', disconnectedAt: null })
      .where(and(eq(channelHealth.channelId, row.id), eq(channelHealth.status, 'disconnected')));
    if (options.spaceId) await placeNewChannel(tx, row.id, options.spaceId, options.assignedBy);
    await settleAudiences(tx, row, {
      requestedEnv: options.keepEnv ? undefined : options.audienceIds && data.env,
      audienceIds,
      spaceId: options.spaceId,
    });
    return row;
  });
}

export const BELONGS_ELSEWHERE = 'That channel belongs to another Space. Ask someone who runs that Space to move it.';

/** Puts a channel that is in no Space into this one. A channel in other Spaces is moved only by the assign route. */
async function placeNewChannel(tx: DbOrTx, channelId: string, spaceId: string, assignedBy: string) {
  const placed = await listChannelSpaceIds(tx, channelId);
  if (placed.includes(spaceId)) return;
  if (placed.length > 0) throw new ChannelChoiceError(BELONGS_ELSEWHERE);
  await tx.insert(channelSpaceAssignments).values({ channelId, spaceId, assignedBy });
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

export async function listChannelSpaceIds(db: DbOrTx, channelId: string): Promise<string[]> {
  const rows = await db
    .select({ spaceId: channelSpaceAssignments.spaceId })
    .from(channelSpaceAssignments)
    .where(eq(channelSpaceAssignments.channelId, channelId));
  return rows.map((r) => r.spaceId);
}

export async function channelHasSpaceAssignment(db: Db, channelId: string): Promise<boolean> {
  const rows = await db
    .select({ id: channelSpaceAssignments.id })
    .from(channelSpaceAssignments)
    .where(eq(channelSpaceAssignments.channelId, channelId))
    .limit(1);
  return rows.length > 0;
}

/**
 * With exactly one active Space there is no choice, so a channel that has no Space (one added before channels were
 * placed when added) belongs to it. With several Spaces nothing is assigned.
 */
export async function assignLooseChannelsToOnlySpace(db: Db, orgId: string, spaceId: string): Promise<void> {
  const active = await db
    .select({ id: spaces.id, createdBy: spaces.createdBy })
    .from(spaces)
    .where(and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')))
    .limit(2);
  const [only] = active;
  if (active.length !== 1 || !only || only.id !== spaceId) return;

  const loose = await db
    .select({ id: channels.id })
    .from(channels)
    .where(
      and(
        eq(channels.orgId, orgId),
        notExists(
          db
            .select({ one: sql`1` })
            .from(channelSpaceAssignments)
            .where(eq(channelSpaceAssignments.channelId, channels.id)),
        ),
      ),
    );
  if (loose.length === 0) return;

  await db
    .insert(channelSpaceAssignments)
    .values(loose.map((c) => ({ channelId: c.id, spaceId: only.id, assignedBy: only.createdBy })))
    .onConflictDoNothing();
}

export async function getChannelsBySpace(db: Db, spaceId: string, orgId: string, env?: ChannelEnv) {
  await assignLooseChannelsToOnlySpace(db, orgId, spaceId);
  const conditions = [
    eq(channelSpaceAssignments.spaceId, spaceId),
    eq(channels.orgId, orgId),
    channelInUse,
    ...(env ? [eq(channels.env, env)] : []),
  ];

  const rows = await db
    .select({ channel: channels, workspaceName: workspaceNameColumn, ...healthColumns() })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .leftJoin(
      platformConnections,
      and(eq(platformConnections.id, channels.platformConnectionId), eq(platformConnections.orgId, channels.orgId)),
    )
    .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
    .where(and(...conditions));

  return withAudiences(
    db,
    { orgId, spaceId },
    rows.map(({ channel, workspaceName, ...health }) => ({ ...channel, workspaceName, ...withHealth(health) })),
  );
}

async function withAudiences<T extends { id: string }>(db: Db, where: { orgId: string; spaceId: string }, rows: T[]) {
  const byChannel = await audiencesOfChannels(
    db,
    where.orgId,
    rows.map((r) => r.id),
    where.spaceId,
  );
  return rows.map((r) => ({ ...r, audiences: byChannel.get(r.id) ?? [] }));
}

export const healthColumns = () => ({
  healthStatus: channelHealth.status,
  disconnectedAt: channelHealth.disconnectedAt,
  lastCheckedAt: channelHealth.lastCheckedAt,
});

/** A channel nobody has checked yet has no health row and reads connected. */
export const withHealth = <T extends { healthStatus: string | null }>(row: T) => ({
  ...row,
  healthStatus: row.healthStatus ?? 'connected',
});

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
 * cross-organisation queries). A caller that acts for one organisation must check that exactly one comes back (soleOwner); one
 * that stores for each organisation uses onePerOrg.
 */
export async function findMonitoredChannelsAcrossOrgs(db: Db, platform: Platform, externalId: string) {
  return db.query.channels.findMany({
    where: and(
      eq(channels.platform, platform),
      eq(channels.externalId, externalId),
      eq(channels.monitor, true),
      channelInUse,
    ),
    columns: { id: true, orgId: true, platformConnectionId: true },
  });
}

export async function countChannelsByEnv(db: Db, orgId: string, env: ChannelEnv): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.env, env), channelInUse));
  return row?.n ?? 0;
}

export async function assignUnplacedChannelsOfConnection(
  db: Db,
  orgId: string,
  connectionId: string,
  space: { id: string; createdBy: string },
  channelIds: string[],
): Promise<void> {
  if (channelIds.length === 0) return;
  const unplaced = await db
    .select({ id: channels.id })
    .from(channels)
    .where(
      and(
        eq(channels.orgId, orgId),
        eq(channels.platformConnectionId, connectionId),
        inArray(channels.id, channelIds),
        notExists(
          db
            .select({ one: sql`1` })
            .from(channelSpaceAssignments)
            .where(eq(channelSpaceAssignments.channelId, channels.id)),
        ),
      ),
    );
  if (unplaced.length === 0) return;
  await db
    .insert(channelSpaceAssignments)
    .values(unplaced.map((c) => ({ channelId: c.id, spaceId: space.id, assignedBy: space.createdBy })))
    .onConflictDoNothing();
}

export async function getUnplacedChannels(db: Db, orgId: string) {
  const rows = await db
    .select({ channel: channels, ...healthColumns() })
    .from(channels)
    .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        channelInUse,
        notExists(
          db
            .select({ one: sql`1` })
            .from(channelSpaceAssignments)
            .where(eq(channelSpaceAssignments.channelId, channels.id)),
        ),
      ),
    );
  return rows.map(({ channel, ...health }) => ({ ...channel, ...withHealth(health) }));
}

export async function countChannelsInSpaceByEnv(db: Db, orgId: string, spaceId: string, env: ChannelEnv) {
  await assignLooseChannelsToOnlySpace(db, orgId, spaceId);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channelSpaceAssignments)
    .innerJoin(channels, eq(channelSpaceAssignments.channelId, channels.id))
    .where(
      and(eq(channelSpaceAssignments.spaceId, spaceId), eq(channels.orgId, orgId), eq(channels.env, env), channelInUse),
    );
  return row?.n ?? 0;
}

export async function orgHasChannels(db: Db, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: channels.id })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), channelInUse))
    .limit(1);
  return row !== undefined;
}

/** Cross-organisation: every email channel that uses this address; a bounce names only the address. */
export async function listEmailChannelsByAddressAcrossOrgs(db: Db, address: string) {
  return db.query.channels.findMany({
    where: and(eq(channels.platform, 'email'), eq(channels.externalId, address)),
    columns: { id: true, orgId: true },
  });
}

/** External ids of the organisation's live channels on one platform. */
export async function listLiveChannelExternalIds(db: Db, orgId: string, platform: Platform) {
  return db
    .select({ externalId: channels.externalId })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.platform, platform), eq(channels.env, 'live'), channelInUse));
}

/** How many of these channel ids belong to the organisation. */
export async function countOrgChannelsAmong(db: Db, orgId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), inArray(channels.id, ids), channelInUse));
  return row?.n ?? 0;
}

export async function getChannel(db: Db, orgId: string, id: string) {
  return db.query.channels.findFirst({ where: and(eq(channels.id, id), eq(channels.orgId, orgId), channelInUse) });
}

/**
 * Turns "See partner replies" on or off for every channel of one platform in one Space, and returns the ones that changed with
 * their connections. Turning it on skips send-only channels, which never read replies. A channel only shared into the Space
 * to look at (view only) is left alone: its own Space decides.
 */
export async function setMonitorForPlatform(
  db: Db,
  orgId: string,
  scope: { spaceId: string; platform: string; monitor: boolean },
) {
  const inSpace = db
    .select({ id: channelSpaceAssignments.channelId })
    .from(channelSpaceAssignments)
    .where(
      and(
        eq(channelSpaceAssignments.spaceId, scope.spaceId),
        or(isNull(channelSpaceAssignments.shareMode), ne(channelSpaceAssignments.shareMode, 'view_only')),
      ),
    );
  const updated = await db
    .update(channels)
    .set({ monitor: scope.monitor })
    .where(
      and(
        eq(channels.orgId, orgId),
        eq(channels.platform, scope.platform),
        channelInUse,
        inArray(channels.id, inSpace),
        ne(channels.monitor, scope.monitor),
        scope.monitor ? eq(channels.sendOnly, false) : undefined,
      ),
    )
    .returning({ connectionId: channels.platformConnectionId });
  return { changed: updated.length, connectionIds: [...new Set(updated.map((row) => row.connectionId))] };
}

export async function updateChannel(
  db: DbOrTx,
  orgId: string,
  id: string,
  changes: Partial<
    Pick<typeof channels.$inferInsert, 'name' | 'env' | 'monitor' | 'sendOnly' | 'noiseThreshold' | 'partnerId'>
  >,
) {
  const [updated] = await db
    .update(channels)
    .set(changes)
    .where(and(eq(channels.id, id), eq(channels.orgId, orgId)))
    .returning();
  return updated;
}

export async function markChannelRemoved(db: Db, orgId: string, id: string) {
  await db
    .update(channels)
    .set({ removedAt: new Date() })
    .where(and(eq(channels.id, id), eq(channels.orgId, orgId)));
}

export async function deleteChannel(db: Db, orgId: string, id: string) {
  await db.delete(channels).where(and(eq(channels.id, id), eq(channels.orgId, orgId)));
}

// Space assignments have no organisation column: callers check the channel's organisation first.

export async function getChannelSpaceAssignment(db: Db, channelId: string, spaceId: string) {
  return db.query.channelSpaceAssignments.findFirst({
    where: and(eq(channelSpaceAssignments.channelId, channelId), eq(channelSpaceAssignments.spaceId, spaceId)),
  });
}

export async function createChannelSpaceAssignment(
  db: Db,
  data: { channelId: string; spaceId: string; isPrimary: boolean; shareMode?: string; assignedBy: string },
) {
  const [assignment] = await db
    .insert(channelSpaceAssignments)
    .values({
      channelId: data.channelId,
      spaceId: data.spaceId,
      isPrimary: data.isPrimary,
      ...(data.shareMode !== undefined && { shareMode: data.shareMode }),
      assignedBy: data.assignedBy,
    })
    .returning();
  return assignment;
}

export async function removeChannelSpaceAssignment(db: Db, channelId: string, spaceId: string) {
  await db
    .delete(channelSpaceAssignments)
    .where(and(eq(channelSpaceAssignments.channelId, channelId), eq(channelSpaceAssignments.spaceId, spaceId)));
}

/** Clears the circuit breaker so sends resume. The caller has checked the channel's organisation. */
export async function resetChannelCircuit(db: Db, channelId: string) {
  await db
    .update(channelHealth)
    .set({ circuitOpen: false, circuitOpenAt: null, circuitOpenReason: null, failureCount24h: 0, status: 'connected' })
    .where(eq(channelHealth.channelId, channelId));
}

/** Adds a live channel from an import with its audiences; one that already exists is left alone. */
export async function insertChannelIfNew(
  db: Db,
  data: {
    orgId: string;
    spaceId: string;
    assignedBy: string;
    platformConnectionId: string;
    partnerId?: string;
    platform: 'email' | 'sms';
    externalId: string;
    name: string;
    /** Who confirmed that the recipient expects the mail, stored with an email channel. */
    consentBy?: string;
  },
  audienceIds: string[],
) {
  const ids = [...new Set(audienceIds)];
  if (ids.length === 0) throw new Error(PICK_AUDIENCE);
  return db.transaction(async (tx) => {
    if ((await countAudiencesInSpace(tx, { orgId: data.orgId, spaceId: data.spaceId }, ids)) !== ids.length) {
      throw new Error('That audience does not belong to this Space');
    }
    const inserted = await tx
      .insert(channels)
      .values({
        orgId: data.orgId,
        platformConnectionId: data.platformConnectionId,
        ...(data.partnerId ? { partnerId: data.partnerId } : {}),
        platform: data.platform,
        externalId: data.externalId,
        name: data.name,
        env: 'live',
        ...(data.consentBy ? { consentConfirmedBy: data.consentBy, consentConfirmedAt: new Date() } : {}),
      })
      .onConflictDoNothing()
      .returning({ id: channels.id });
    const row = inserted[0];
    if (!row) return false;
    await linkChannelToConnection(tx, {
      orgId: data.orgId,
      channelId: row.id,
      connectionId: data.platformConnectionId,
    });
    await placeNewChannel(tx, row.id, data.spaceId, data.assignedBy);
    await addChannelAudiences(tx, row.id, ids);
    return true;
  });
}

export async function findChannelByExternalId(db: Db, orgId: string, platform: Platform, externalId: string) {
  return db.query.channels.findFirst({
    where: and(eq(channels.orgId, orgId), eq(channels.platform, platform), eq(channels.externalId, externalId)),
  });
}

/** Cross-organisation: every channel on the platform with this external id. */
export async function listChannelsOnPlatformAcrossOrgs(db: Db, platform: Platform, externalId: string) {
  return db.query.channels.findMany({
    where: and(eq(channels.platform, platform), eq(channels.externalId, externalId), channelInUse),
    columns: { id: true, orgId: true, platformConnectionId: true, partnerId: true },
  });
}

/** Marks the channel disconnected in its health record, creating the record if the channel has none yet. */
export async function markChannelDisconnected(db: Db, channelId: string) {
  await db
    .insert(channelHealth)
    .values({ channelId, status: 'disconnected', disconnectedAt: new Date() })
    .onConflictDoUpdate({
      target: channelHealth.channelId,
      set: { status: 'disconnected', disconnectedAt: new Date() },
    });
}

export async function isChannelDisconnected(db: Db, channelId: string): Promise<boolean> {
  const health = await db.query.channelHealth.findFirst({
    where: eq(channelHealth.channelId, channelId),
    columns: { status: true },
  });
  return health?.status === 'disconnected';
}

/** Cross-organisation: the ids of every channel on these connections. Used only to queue health checks. */
export async function listChannelIdsForConnectionsAcrossOrgs(db: Db, connectionIds: string[]) {
  if (connectionIds.length === 0) return [];
  return db
    .select({ id: channels.id })
    .from(channels)
    .where(and(inArray(channels.platformConnectionId, connectionIds), channelInUse));
}

/** Which of these channels are paused by their circuit breaker until an operator resets it. */
export async function listOpenCircuitChannelIds(db: Db, orgId: string, channelIds: string[]): Promise<Set<string>> {
  if (channelIds.length === 0) return new Set();
  const rows = await db
    .select({ id: channels.id })
    .from(channels)
    .innerJoin(channelHealth, eq(channelHealth.channelId, channels.id))
    .where(and(eq(channels.orgId, orgId), inArray(channels.id, channelIds), eq(channelHealth.circuitOpen, true)));
  return new Set(rows.map((r) => r.id));
}
