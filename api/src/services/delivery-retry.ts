import { channelDispatchQueue } from '../queues.js';
import { readOnlyMessage } from './can-send.js';
import { canOperateSpace } from '../lib/space-access.js';
import { getAnnouncement } from '../repositories/announcements.js';
import {
  RETRIABLE_STATUSES,
  getDeliveryWithChannel,
  resetFailedDelivery,
  restoreFailedDelivery,
} from '../repositories/delivery.js';
import type { Db } from '../db/index.js';

export type RetryOutcome = 'queued' | 'not_found' | 'forbidden' | 'read_only' | 'sms' | 'not_failed' | 'queue_failed';

type RetryRequest = {
  orgId: string;
  userId: string;
  orgRole: string | null;
  announcementId: string;
  channelId: string;
};

/** Sends a failed delivery again, to its own channel only. */
export async function retryDelivery(db: Db, req: RetryRequest): Promise<RetryOutcome> {
  const { orgId, announcementId, channelId } = req;
  const announcement = await getAnnouncement(db, announcementId, orgId);
  const delivery = announcement ? await getDeliveryWithChannel(db, orgId, announcementId, channelId) : undefined;
  if (!announcement || !delivery) return 'not_found';
  if (!(await canOperateSpace(db, req.userId, req.orgRole, announcement.spaceId))) return 'forbidden';
  if ((await readOnlyMessage(db, orgId)) !== null) return 'read_only';
  if (delivery.channel.platform === 'sms') return 'sms';
  if (!RETRIABLE_STATUSES.includes(delivery.status)) return 'not_failed';
  if (!(await resetFailedDelivery(db, orgId, announcementId, channelId))) return 'not_failed';
  try {
    await channelDispatchQueue.add('channel-dispatch', {
      announcementId,
      channelId,
      env: delivery.channel.env,
      manual: true,
    });
  } catch {
    await restoreFailedDelivery(db, orgId, announcementId, channelId, 'The retry could not be started. Try again.');
    return 'queue_failed';
  }
  return 'queued';
}
