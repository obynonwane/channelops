import { channelDispatchQueue } from '../queues.js';
import { listOpenCircuitChannelIds } from '../repositories/channels.js';
import { listFailedDeliveries, resetFailedDelivery, restoreFailedDelivery } from '../repositories/delivery.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';
import { getWallet } from './credits.js';
import { creditsEnforced, payerOf, quoteSend } from './send-credits.js';

type SmsChannel = { platform: string; platformConnectionId: string; env: string };

export type SmsRetryOutcome = { retried: number } | { shortBy: { needed: number; balance: number } };

/** Platform-credit SMS channels only: a connection with its own account (BYOK) is billed elsewhere. */
async function usesCredits(db: Db, orgId: string, channel: SmsChannel): Promise<boolean> {
  if (channel.platform !== 'sms') return false;
  const connection = await getPlatformConnection(db, channel.platformConnectionId, orgId);
  const meta = connection?.meta as Record<string, unknown> | null;
  return !meta?.['accountSid'];
}

/** Sends every failed or given-up credit SMS delivery of an announcement again, one job per channel. */
export async function retrySmsDeliveries(
  db: Db,
  orgId: string,
  announcement: { id: string; createdBy: string; payerUserId: string | null },
): Promise<SmsRetryOutcome> {
  const announcementId = announcement.id;
  const rows = await listFailedDeliveries(db, orgId, announcementId);
  const paused = await listOpenCircuitChannelIds(
    db,
    orgId,
    rows.map((r) => r.channelId),
  );
  const targets: Array<{ channelId: string; env: string }> = [];
  const priced: Array<Parameters<typeof quoteSend>[2][number]> = [];
  for (const row of rows) {
    if (paused.has(row.channelId)) continue;
    const channel = (row as unknown as { channel: SmsChannel }).channel;
    if (channel && (await usesCredits(db, orgId, channel))) {
      targets.push({ channelId: row.channelId, env: channel.env });
      priced.push(channel as unknown as Parameters<typeof quoteSend>[2][number]);
    }
  }
  if (targets.length === 0) return { retried: 0 };

  if (await creditsEnforced(db)) {
    const wallet = await getWallet(db, orgId, payerOf(announcement), 'sms');
    const balance = wallet.allowance + wallet.topup;
    const needed = (await quoteSend(db, { ...announcement, orgId }, priced)).get('sms') ?? 0;
    if (balance < needed) return { shortBy: { needed, balance } };
  }

  let retried = 0;
  for (const { channelId, env } of targets) {
    if (!(await resetFailedDelivery(db, orgId, announcementId, channelId))) continue;
    try {
      await channelDispatchQueue.add('channel-dispatch', { announcementId, channelId, env, manual: true });
      retried++;
    } catch {
      await restoreFailedDelivery(db, orgId, announcementId, channelId, 'The retry could not be started. Try again.');
    }
  }
  return { retried };
}
