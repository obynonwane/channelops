import { eq, and, sql } from 'drizzle-orm';
import { deliveryLog } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { DeliveryStatus } from '../types/index.js';

export async function initDeliveryRows(
  db: Db,
  announcementId: string,
  channelIds: string[]
) {
  if (channelIds.length === 0) return [];
  const rows = channelIds.map(channelId => ({ announcementId, channelId }));
  return db
    .insert(deliveryLog)
    .values(rows)
    .onConflictDoNothing()
    .returning();
}

export async function updateDeliveryStatus(
  db: Db,
  announcementId: string,
  channelId: string,
  status: DeliveryStatus,
  extra?: { messageId?: string; error?: string }
) {
  await db
    .update(deliveryLog)
    .set({
      status,
      sentAt: status === 'sent' ? new Date() : undefined,
      messageId: extra?.messageId,
      error: extra?.error,
      attemptCount: sql`${deliveryLog.attemptCount} + 1`,
    })
    .where(
      and(
        eq(deliveryLog.announcementId, announcementId),
        eq(deliveryLog.channelId, channelId)
      )
    );
}

export async function getDeliveryStatus(db: Db, announcementId: string) {
  return db.query.deliveryLog.findMany({
    where: eq(deliveryLog.announcementId, announcementId),
    with: { channel: true },
  });
}
