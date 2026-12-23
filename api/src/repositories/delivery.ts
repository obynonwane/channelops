import { eq, and, count, gte, inArray, sql } from 'drizzle-orm';
import { announcements, deliveryLog } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';
import { announcementIdInOrg } from './announcements.js';
import type { DeliveryStatus } from '../types/index.js';

export async function initDeliveryRows(db: Db, announcementId: string, channelIds: string[]) {
  if (channelIds.length === 0) return [];
  const rows = channelIds.map((channelId) => ({ announcementId, channelId }));
  return db.insert(deliveryLog).values(rows).onConflictDoNothing().returning();
}

export async function deleteDeliveryRows(db: Db | Tx, orgId: string, announcementId: string) {
  await db
    .delete(deliveryLog)
    .where(
      and(
        eq(deliveryLog.announcementId, announcementId),
        inArray(deliveryLog.announcementId, announcementIdInOrg(db, orgId, announcementId)),
      ),
    );
}

export async function updateDeliveryStatus(
  db: Db,
  announcementId: string,
  channelId: string,
  status: DeliveryStatus,
  extra?: { messageId?: string; error?: string },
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
    .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
}

export async function getDeliveryStatus(db: Db, announcementId: string) {
  return db.query.deliveryLog.findMany({
    where: eq(deliveryLog.announcementId, announcementId),
    with: { channel: true },
  });
}

export async function listFailedDeliveries(db: Db, orgId: string, announcementId: string) {
  return db.query.deliveryLog.findMany({
    where: and(
      eq(deliveryLog.announcementId, announcementId),
      inArray(deliveryLog.status, RETRIABLE_STATUSES),
      inArray(
        deliveryLog.announcementId,
        db
          .select({ id: announcements.id })
          .from(announcements)
          .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId))),
      ),
    ),
    with: { channel: true },
  });
}

/** How many deliveries the organisation's announcements have made since `since`. */
export async function countDeliveriesSince(db: Db, orgId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(deliveryLog)
    .innerJoin(announcements, eq(deliveryLog.announcementId, announcements.id))
    .where(and(eq(announcements.orgId, orgId), gte(deliveryLog.sentAt, since)));
  return row?.total ?? 0;
}

/** One delivery of an announcement, with its channel, or nothing when the announcement is not in the organisation. */
export async function getDeliveryWithChannel(db: Db, orgId: string, announcementId: string, channelId: string) {
  const row = await db.query.deliveryLog.findFirst({
    where: and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)),
    with: { channel: true, announcement: { columns: { orgId: true } } },
  });
  return row && row.announcement.orgId === orgId ? row : undefined;
}

export const RETRIABLE_STATUSES = ['failed', 'permanently_failed'];

/** Puts a failed or given-up delivery back to pending for a manual retry. False when it had already moved on, so a double click retries once. */
export async function resetFailedDelivery(
  db: Db,
  orgId: string,
  announcementId: string,
  channelId: string,
): Promise<boolean> {
  const reset = await db
    .update(deliveryLog)
    .set({ status: 'pending', error: null, attemptCount: 0 })
    .where(
      and(
        eq(deliveryLog.announcementId, announcementId),
        eq(deliveryLog.channelId, channelId),
        inArray(deliveryLog.status, RETRIABLE_STATUSES),
        inArray(
          deliveryLog.announcementId,
          db
            .select({ id: announcements.id })
            .from(announcements)
            .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId))),
        ),
      ),
    )
    .returning({ id: deliveryLog.id });
  return reset.length > 0;
}

/** Puts a delivery back to failed with a reason, when its retry could not be started. */
export async function restoreFailedDelivery(
  db: Db,
  orgId: string,
  announcementId: string,
  channelId: string,
  error: string,
) {
  await db
    .update(deliveryLog)
    .set({ status: 'failed', error })
    .where(
      and(
        eq(deliveryLog.announcementId, announcementId),
        eq(deliveryLog.channelId, channelId),
        inArray(
          deliveryLog.announcementId,
          db
            .select({ id: announcements.id })
            .from(announcements)
            .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId))),
        ),
      ),
    );
}

/** Channels that received an announcement of this organisation. */
export async function listSentChannelIds(db: Db, orgId: string, announcementId: string): Promise<string[]> {
  const rows = await db
    .select({ channelId: deliveryLog.channelId })
    .from(deliveryLog)
    .innerJoin(announcements, eq(announcements.id, deliveryLog.announcementId))
    .where(
      and(
        eq(deliveryLog.announcementId, announcementId),
        eq(deliveryLog.status, 'sent'),
        eq(announcements.orgId, orgId),
      ),
    );
  return rows.map((r) => r.channelId);
}
