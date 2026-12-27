import { getAnnouncement } from '../../repositories/announcements.js';
import { chargeCreditsAllowingDebt } from '../credits.js';
import { FALLBACK_COUNTRY, getRate } from '../pricing.js';
import { creditsEnforced, payerOf } from '../send-credits.js';
import type { Db } from '../../db/index.js';

export const INBOUND_CREDIT_CATEGORY = 'inbound';

/**
 * Charges the person who paid for the announcement the credits staff set for a received reply. Nothing is charged while staff
 * have not switched credits on, when the price is zero, or when the thread has no announcement to name a payer. A reply is
 * never refused for want of credits: the balance may go below zero (ADR 0037). One charge per received email.
 */
export async function chargeForReply(
  db: Db,
  thread: { orgId: string; announcementId: string | null },
  inboundEmailId: string,
): Promise<void> {
  if (!thread.announcementId || !(await creditsEnforced(db))) return;
  const announcement = await getAnnouncement(db, thread.announcementId, thread.orgId);
  if (!announcement) return;
  const rate =
    (await getRate(db, { creditType: 'email', country: FALLBACK_COUNTRY, category: INBOUND_CREDIT_CATEGORY })) ?? null;
  if (rate === null || rate <= 0) return;
  await chargeCreditsAllowingDebt(db, {
    orgId: thread.orgId,
    userId: payerOf(announcement),
    type: 'email',
    amount: rate,
    reference: `inbound-email:${inboundEmailId}`,
  });
}
