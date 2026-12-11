import { and, eq } from 'drizzle-orm';
import { creditHolds, type createDb } from '../db/index.js';
import { refundCredits } from './credit-wallet.js';

type Db = ReturnType<typeof createDb>;

/** Gives back the credits set aside for a scheduled send, just before its messages are paid for one by one. */
export async function releaseHolds(db: Db, announcementId: string): Promise<void> {
  const held = await db
    .select()
    .from(creditHolds)
    .where(and(eq(creditHolds.announcementId, announcementId), eq(creditHolds.status, 'held')));
  for (const hold of held) {
    await refundCredits(db, {
      orgId: hold.orgId,
      userId: hold.userId,
      type: hold.creditType,
      reference: `hold:${announcementId}`,
      reason: 'hold_release',
    });
    await db
      .update(creditHolds)
      .set({ status: 'released', releasedAt: new Date() })
      .where(and(eq(creditHolds.id, hold.id), eq(creditHolds.orgId, hold.orgId)));
  }
}
