import { and, eq } from 'drizzle-orm';
import { deliveryLog, type createDb } from '../db/index.js';

const REASONS = {
  'no-connection': 'This connection no longer exists. Connect it again to send here.',
  'no-credentials': 'This connection has no saved credentials. Connect it again to send here.',
};

/** A delivery with nothing to send through ends failed with a reason, so the operator sees it and can retry. */
export async function failUnsendable(
  db: ReturnType<typeof createDb>,
  announcementId: string,
  channelId: string,
  reason: keyof typeof REASONS,
): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'failed', error: REASONS[reason] })
    .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
}
