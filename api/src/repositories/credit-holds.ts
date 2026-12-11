import { and, eq } from 'drizzle-orm';
import { creditHolds } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type CreditHold = typeof creditHolds.$inferSelect;

export async function insertHold(
  db: Db | Tx,
  values: { orgId: string; announcementId: string; userId: string; creditType: string; amount: number },
): Promise<void> {
  await db.insert(creditHolds).values(values);
}

export async function listHeld(db: Db | Tx, scope: { orgId: string; announcementId: string }): Promise<CreditHold[]> {
  return db
    .select()
    .from(creditHolds)
    .where(
      and(
        eq(creditHolds.orgId, scope.orgId),
        eq(creditHolds.announcementId, scope.announcementId),
        eq(creditHolds.status, 'held'),
      ),
    );
}

export async function markReleased(db: Db | Tx, scope: { orgId: string; id: string }, now: Date): Promise<void> {
  await db
    .update(creditHolds)
    .set({ status: 'released', releasedAt: now })
    .where(and(eq(creditHolds.id, scope.id), eq(creditHolds.orgId, scope.orgId)));
}

/** The announcements whose credits are set aside from this person's wallets. */
export async function listAnnouncementsHeldFrom(
  db: Db | Tx,
  scope: { orgId: string; userId: string },
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ announcementId: creditHolds.announcementId })
    .from(creditHolds)
    .where(
      and(eq(creditHolds.orgId, scope.orgId), eq(creditHolds.userId, scope.userId), eq(creditHolds.status, 'held')),
    );
  return rows.map((r) => r.announcementId);
}
