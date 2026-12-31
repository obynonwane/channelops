import { eq, and, count } from 'drizzle-orm';
import { createDb, announcementAcks, announcements } from '../db/index.js';
import { emitWebhookEvent } from '../lib/emit-webhook.js';

export async function markAcknowledged(
  db: ReturnType<typeof createDb>,
  ackId: string,
  announcementId: string,
  platform: string,
  now: Date,
): Promise<void> {
  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: now, platform })
    .where(eq(announcementAcks.id, ackId));

  const [remainingPending] = await db
    .select({ cnt: count() })
    .from(announcementAcks)
    .where(and(eq(announcementAcks.announcementId, announcementId), eq(announcementAcks.status, 'pending')));
  if ((remainingPending?.cnt ?? 0) === 0) {
    const [confirmedCount] = await db
      .select({ cnt: count() })
      .from(announcementAcks)
      .where(eq(announcementAcks.announcementId, announcementId));
    const ann = await db.query.announcements.findFirst({
      where: eq(announcements.id, announcementId),
      columns: { orgId: true, spaceId: true },
    });
    if (ann) {
      await emitWebhookEvent({
        event: 'ack.completed',
        orgId: ann.orgId,
        spaceId: ann.spaceId,
        payload: { announcementId, confirmedCount: confirmedCount?.cnt ?? 0 },
      }).catch(() => {});
    }
  }
}
