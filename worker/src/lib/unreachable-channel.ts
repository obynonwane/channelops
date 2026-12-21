import { and, eq } from 'drizzle-orm';
import { deliveryLog, type createDb } from '../db/index.js';

export const UNREACHABLE_CHANNEL = 'We could not reach this channel. Reconnect it, then try again.';

export async function failUnreachableChannel(
  db: ReturnType<typeof createDb>,
  announcementId: string,
  channelId: string,
): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'failed', error: UNREACHABLE_CHANNEL })
    .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
}
