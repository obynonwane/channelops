import type { Db } from '../db/index.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { listAnnouncementsHeldFrom } from '../repositories/credit-holds.js';
import { moveHolds, releaseHolds } from './credit-holds.js';
import { RemovalError } from './seat-removal-error.js';

type Answer = {
  kind: 'announcement' | 'reminder';
  id: string;
  action: 'reassign' | 'cancel';
  toUserId?: string | undefined;
};

/** Credits set aside for a send follow it to its new payer. Refuses the removal when the new payer cannot cover them. */
export async function moveHoldsForAnswers(
  db: Db,
  scope: { orgId: string; userId: string },
  answers: Answer[],
): Promise<Array<{ announcementId: string; toUserId: string }>> {
  const moved: Array<{ announcementId: string; toUserId: string }> = [];
  try {
    for (const a of answers) {
      if (a.kind !== 'announcement' || a.action !== 'reassign' || !a.toUserId) continue;
      await moveHolds(db, { orgId: scope.orgId, announcementId: a.id, toUserId: a.toUserId });
      moved.push({ announcementId: a.id, toUserId: a.toUserId });
    }
  } catch (err) {
    await moveHoldsBack(db, scope, moved);
    throw new RemovalError(err instanceof Error ? err.message : 'The new person cannot cover the credits.', 409);
  }
  return moved;
}

export async function moveHoldsBack(
  db: Db,
  scope: { orgId: string; userId: string },
  moved: Array<{ announcementId: string }>,
): Promise<void> {
  for (const m of moved) {
    await moveHolds(db, { orgId: scope.orgId, announcementId: m.announcementId, toUserId: scope.userId }).catch((err) =>
      console.error('[seats] could not move set-aside credits back:', err instanceof Error ? err.message : err),
    );
  }
}

/** A cancelled send gives its credits back. */
export async function releaseHoldsForAnswers(db: Db, orgId: string, answers: Answer[]): Promise<void> {
  for (const a of answers) {
    if (a.kind === 'announcement' && a.action === 'cancel') await releaseHolds(db, orgId, a.id);
  }
}

/** When a seat closes, what is still set aside from it moves to the heir, or is given back when the heir cannot cover it. */
export async function settleHoldsAtClose(
  db: Db | Tx,
  scope: { orgId: string; userId: string },
  heir: string | undefined,
): Promise<void> {
  for (const announcementId of await listAnnouncementsHeldFrom(db, scope)) {
    try {
      if (!heir) throw new Error('no heir');
      await moveHolds(db, { orgId: scope.orgId, announcementId, toUserId: heir });
    } catch {
      await releaseHolds(db, scope.orgId, announcementId);
    }
  }
}
