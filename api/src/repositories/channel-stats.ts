import { and, count, eq, inArray, sql } from 'drizzle-orm';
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

export const effectivenessScore = (total: number, delivered: number, confirmed: number) => {
  const deliveredRate = total > 0 ? delivered / total : 1;
  const confirmationRate = delivered > 0 ? Math.min(confirmed / delivered, 1) : 0;
  return Math.round(deliveredRate * 60 + confirmationRate * 40);
};

/** The effectiveness score of each of these channels, read together. */
export async function channelScores(db: Db, channelIds: string[]): Promise<Map<string, number>> {
  const scores = new Map<string, number>();
  if (channelIds.length === 0) return scores;
  const [delivery, confirmations] = await Promise.all([
    db
      .select({
        channelId: deliveryLog.channelId,
        total: count(deliveryLog.id),
        delivered: sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`,
      })
      .from(deliveryLog)
      .where(inArray(deliveryLog.channelId, channelIds))
      .groupBy(deliveryLog.channelId),
    db
      .select({ channelId: announcementAcks.channelId, confirmed: count(announcementAcks.id) })
      .from(announcementAcks)
      .where(and(inArray(announcementAcks.channelId, channelIds), sql`${announcementAcks.status} = 'acknowledged'`))
      .groupBy(announcementAcks.channelId),
  ]);
  const stats = new Map(delivery.map((r) => [r.channelId, r]));
  const confirmed = new Map(confirmations.map((r) => [r.channelId, Number(r.confirmed)]));
  for (const id of channelIds) {
    const row = stats.get(id);
    scores.set(id, effectivenessScore(Number(row?.total ?? 0), Number(row?.delivered ?? 0), confirmed.get(id) ?? 0));
  }
  return scores;
}
