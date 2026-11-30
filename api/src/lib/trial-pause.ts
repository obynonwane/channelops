import { eq } from 'drizzle-orm';
import { orgs } from '../db/schema.js';

/**
 * Pause the trial clock when an org is waiting on an external approval
 * (WhatsApp Meta verification, 10DLC registration, etc.).
 * Safe to call multiple times — no-ops if trial already paused or ended.
 */
export async function pauseTrial(
  db: ReturnType<typeof import('../database.js').getDb>,
  orgId: string,
  reason: string,
): Promise<void> {
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { trialEndsAt: true, trialPausedAt: true },
  });
  if (!org) return;
  // Only pause if in trial and not already paused
  if (!org.trialEndsAt || org.trialPausedAt) return;
  if (org.trialEndsAt <= new Date()) return;

  const daysRemaining = Math.ceil((org.trialEndsAt.getTime() - Date.now()) / 86_400_000);
  await db
    .update(orgs)
    .set({
      trialPausedAt: new Date(),
      trialPausedReason: reason,
      trialDaysRemainingAtPause: daysRemaining,
      trialEndsAt: new Date('9999-12-31T00:00:00Z'),
    })
    .where(eq(orgs.id, orgId));
}

/**
 * Resume the trial clock after external approval comes through.
 * Restores the remaining days from when the trial was paused.
 */
export async function resumeTrial(db: ReturnType<typeof import('../database.js').getDb>, orgId: string): Promise<void> {
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { trialPausedAt: true, trialDaysRemainingAtPause: true },
  });
  if (!org?.trialPausedAt) return;

  const daysLeft = org.trialDaysRemainingAtPause ?? 14;
  const newEnd = new Date(Date.now() + daysLeft * 86_400_000);

  await db
    .update(orgs)
    .set({
      trialPausedAt: null,
      trialPausedReason: null,
      trialDaysRemainingAtPause: null,
      trialEndsAt: newEnd,
    })
    .where(eq(orgs.id, orgId));
}
