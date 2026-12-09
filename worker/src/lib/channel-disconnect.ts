import { and, eq } from 'drizzle-orm';
import { channelHealth, deliveryLog, platformConnections, type createDb } from '../db/index.js';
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
  await emitWebhookEvent({
    event: 'channel.disconnected',
    orgId: channel.orgId,
    payload: { channelId: channel.id, platform: channel.platform, channelName: channel.name },
  }).catch(() => {});
  await notifyOrgAdmins(
    channel.orgId,
    `Channel disconnected — ${channel.name} on ${platformLabel}`,
    `Your ${platformLabel} channel "${channel.name}" has disconnected. Partners on this channel are no longer receiving announcements.\n\nReconnect it at: ${webAppUrl()}/channels`,
    'channel_disconnected',
  ).catch(() => {});
}

/** Records a failed send on the delivery. A channel that is gone is also marked disconnected. Returns true when it is gone. */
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
  if (!isDeadChannel(err)) return false;
  if (err.scope === 'connection') {
    await db
      .update(platformConnections)
      .set({ status: 'revoked' })
      .where(eq(platformConnections.id, channel.platformConnectionId))
      .catch((revokeErr: unknown) =>
        console.error('[channel-disconnect] could not mark the connection revoked:', revokeErr),
      );
  }
  await markChannelDisconnected(db, channel).catch((markErr: unknown) =>
    console.error('[channel-disconnect] could not mark the channel disconnected:', markErr),
  );
  return true;
}
