import { and, eq, inArray } from 'drizzle-orm';
import { deliveryLog, orgs, type createDb } from '../db/index.js';

type Db = ReturnType<typeof createDb>;

/** Shown on a delivery that waits for the payment. */
export const READ_ONLY_REASON =
  'Sending is paused because a payment is overdue. It will go out once the payment is made.';

/** Shown on a send that is given up, because nothing sends it later. */
export const READ_ONLY_FAILED_REASON = 'Not sent because a payment was overdue.';

/** True once the grace period for an unpaid renewal has ended. Sending is stopped on every channel until payment clears. */
export function isReadOnly(readOnlyAt: Date | null | undefined, now = new Date()): boolean {
  return readOnlyAt != null && readOnlyAt.getTime() <= now.getTime();
}

/** A failed read throws, so the job is retried and a send is never let through by mistake. */
export async function orgIsReadOnly(db: Db, orgId: string): Promise<boolean> {
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { readOnlyAt: true } });
  return isReadOnly(org?.readOnlyAt);
}

/**
 * What happens to deliveries that come due while the organisation is read-only. A scheduled live send is held and goes out
 * when payment clears (the held-sends job); any other is failed with the reason, as nothing would pick it up later.
 * With no `channelId`, every delivery of the announcement that is still waiting.
 */
export async function stopForPayment(
  db: Db,
  target: { announcementId: string; channelId?: string; hold: boolean },
): Promise<void> {
  const status = target.hold ? 'held' : 'failed';
  await db
    .update(deliveryLog)
    .set({ status, error: target.hold ? READ_ONLY_REASON : READ_ONLY_FAILED_REASON })
    .where(
      and(
        eq(deliveryLog.announcementId, target.announcementId),
        target.channelId
          ? and(eq(deliveryLog.channelId, target.channelId), inArray(deliveryLog.status, ['pending', 'held']))
          : eq(deliveryLog.status, 'pending'),
      ),
    );
}
