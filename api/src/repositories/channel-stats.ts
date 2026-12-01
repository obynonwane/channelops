import { and, count, eq, sql } from 'drizzle-orm';
import { announcementAcks, deliveryLog } from '../db/index.js';
import type { Db } from '../db/index.js';

// The caller has checked the channel's organisation; delivery and confirmation rows are scoped through it.

export async function getChannelDeliveryStats(db: Db, channelId: string) {
  const [stats] = await db
    .select({
      total: count(deliveryLog.id),
      delivered: sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`,
      failed: sql<number>`sum(case when ${deliveryLog.status} in ('failed','permanently_failed') then 1 else 0 end)`,
    })
    .from(deliveryLog)
    .where(eq(deliveryLog.channelId, channelId));
  return stats;
}

export async function countChannelConfirmations(db: Db, channelId: string): Promise<number> {
  const [row] = await db
    .select({ confirmed: count(announcementAcks.id) })
    .from(announcementAcks)
    .where(and(eq(announcementAcks.channelId, channelId), sql`${announcementAcks.status} = 'acknowledged'`));
  return Number(row?.confirmed ?? 0);
}
