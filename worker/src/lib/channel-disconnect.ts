import { and, eq, inArray } from 'drizzle-orm';
import {
  channelHealth,
  channels,
  channelSpaceAssignments,
  deliveryLog,
  platformConnections,
  type createDb,
} from '../db/index.js';
import { isDeadChannel } from './send-errors.js';
import { emitWebhookEvent } from './emit-webhook.js';
import { notifyOrgAdmins } from './notify-org.js';
import { webAppUrl } from './web-app-url.js';

type Db = ReturnType<typeof createDb>;

export interface DisconnectedChannel {
  id: string;
  platformConnectionId: string;
  orgId: string;
  name: string;
  platform: string;
}

/** Records the channel as disconnected. The event and the notice go out only when it was not already disconnected. */
export async function markChannelDisconnected(db: Db, channel: DisconnectedChannel): Promise<void> {
  const previous = await db.query.channelHealth.findFirst({
    where: eq(channelHealth.channelId, channel.id),
    columns: { status: true },
  });
  const now = new Date();
  const row = { status: 'disconnected', lastCheckedAt: now, disconnectedAt: now };
  await db
    .insert(channelHealth)
    .values({ channelId: channel.id, ...row })
    .onConflictDoUpdate({ target: channelHealth.channelId, set: row });
  if (previous?.status === 'disconnected') return;

  const platformLabel = channel.platform.charAt(0).toUpperCase() + channel.platform.slice(1).replace('_', ' ');
  const assigned = await db.query.channelSpaceAssignments.findMany({
    where: eq(channelSpaceAssignments.channelId, channel.id),
    columns: { spaceId: true },
  });
  for (const { spaceId } of assigned) {
    await emitWebhookEvent({
      event: 'channel.disconnected',
      orgId: channel.orgId,
      spaceId,
      payload: { channelId: channel.id, platform: channel.platform, channelName: channel.name },
    }).catch(() => {});
  }
  await notifyOrgAdmins(
    channel.orgId,
    `Channel disconnected — ${channel.name} on ${platformLabel}`,
    `Your ${platformLabel} channel "${channel.name}" has disconnected. Partners on this channel are no longer receiving announcements.\n\nReconnect it at: ${webAppUrl()}/channels`,
    'channel_disconnected',
  ).catch(() => {});
}

/**
 * The rest of a revoked connection's live channels cannot send either. They are recorded quietly: the admin already
 * has one notice. Test channels are left out because the health check never looks at them again to bring them back.
 */
async function markSiblingsDisconnected(db: Db, channel: DisconnectedChannel): Promise<void> {
  const others = await db.query.channels.findMany({
    where: and(eq(channels.platformConnectionId, channel.platformConnectionId), eq(channels.orgId, channel.orgId)),
    columns: { id: true, env: true },
  });
  const liveIds = others.filter((c) => c.env === 'live' && c.id !== channel.id).map((c) => c.id);
  if (liveIds.length === 0) return;
  const down = await db.query.channelHealth.findMany({
    where: and(inArray(channelHealth.channelId, liveIds), eq(channelHealth.status, 'disconnected')),
    columns: { channelId: true },
  });
  const alreadyDown = new Set(down.map((h) => h.channelId));
  const now = new Date();
  const rows = liveIds
    .filter((id) => !alreadyDown.has(id))
    .map((id) => ({ channelId: id, status: 'disconnected', lastCheckedAt: now, disconnectedAt: now }));
  if (rows.length === 0) return;
  await db
    .insert(channelHealth)
    .values(rows)
    .onConflictDoUpdate({
      target: channelHealth.channelId,
      set: { status: 'disconnected', lastCheckedAt: now, disconnectedAt: now },
    });
}

/**
 * Acts on an error that says the channel is gone: it is marked disconnected, and when the connection's token is the
 * problem the connection is marked revoked and so are its other live channels. The shared bot belongs to us, so its
 * rejected token revokes nothing, and the send still counts as dead. Returns true for any dead-channel error.
 */
export async function recordDeadChannel(db: Db, channel: DisconnectedChannel, err: unknown): Promise<boolean> {
  if (!isDeadChannel(err)) return false;
  if (err.scope === 'connection') {
    const connection = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, channel.platformConnectionId),
      columns: { meta: true },
    });
    if ((connection?.meta as Record<string, unknown> | null)?.['sharedBot'] === true) {
      console.error('[channel-disconnect] the shared bot token was rejected:', err.message);
      return true;
    }
    await db
      .update(platformConnections)
      .set({ status: 'revoked' })
      .where(eq(platformConnections.id, channel.platformConnectionId))
      .catch((revokeErr: unknown) =>
        console.error('[channel-disconnect] could not mark the connection revoked:', revokeErr),
      );
    await markSiblingsDisconnected(db, channel).catch((siblingErr: unknown) =>
      console.error('[channel-disconnect] could not mark the connection channels disconnected:', siblingErr),
    );
  }
  await markChannelDisconnected(db, channel).catch((markErr: unknown) =>
    console.error('[channel-disconnect] could not mark the channel disconnected:', markErr),
  );
  return true;
}

/** Records a failed send on the delivery, then acts on a dead channel. Returns true when the channel is gone. */
export async function recordFailedSend(
  db: Db,
  channel: DisconnectedChannel,
  announcementId: string,
  err: unknown,
): Promise<boolean> {
  await db
    .update(deliveryLog)
    .set({ status: 'failed', error: err instanceof Error ? err.message : String(err) })
    .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channel.id)));
  return recordDeadChannel(db, channel, err);
}

/** For jobs that send on their own schedule: a live channel found dead is recorded, and a failure to record never stops the job. */
export async function noteDeadChannel(
  db: Db,
  channel: DisconnectedChannel & { env: string },
  err: unknown,
): Promise<void> {
  if (channel.env !== 'live') return;
  await recordDeadChannel(db, channel, err).catch((recordErr: unknown) =>
    console.error('[channel-disconnect] could not record the dead channel:', recordErr),
  );
}
