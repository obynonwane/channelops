import type { Db } from '../db/index.js';
import {
  listDueSubscriptions,
  markOrgReadOnly,
  recordPaymentFailure,
  tryBillingRunLock,
  type DueSubscription,
} from '../repositories/billing-records.js';
import { endSubscription } from './billing-account.js';
import { emailPaymentFailed, emailSendingPaused } from './billing-email.js';
import { renewSubscription } from './billing.js';
import { getProvider } from './payments/registry.js';
import { applyDueRemovals } from './seat-removal.js';
import { readDisabledProviders } from './payment-providers.js';
import { getPricing } from './pricing.js';

function isRegistered(name: string): boolean {
  try {
    getProvider(name);
    return true;
  } catch {
    return false;
  }
}

const DAY = 24 * 3600 * 1000;

export type CycleSummary = {
  renewed: number;
  failed: number;
  readOnly: number;
  skipped: number;
  errors: number;
  ended: number;
};

export type CycleOptions = { orgId?: string; retryDays?: number[]; graceDays?: number };

type Timing = { retryDays: number[]; graceDays: number; disabledProviders: string[] };

const after = (from: Date, days: number): Date => new Date(from.getTime() + days * DAY);

/** After a failure, the next try is on the retry day for that failure count; none once the days are used up. */
function nextTry(failedAt: Date, failures: number, retryDays: number[]): Date | null {
  const days = retryDays[failures - 1];
  return days === undefined ? null : after(failedAt, days);
}

function isWaiting(sub: DueSubscription, now: Date, retryDays: number[]): boolean {
  if (sub.readOnlyAt) return true;
  if (!sub.paymentFailedAt) return false;
  const due = nextTry(sub.paymentFailedAt, sub.paymentFailureCount, retryDays);
  return due === null || now < due;
}

async function pauseIfGraceEnded(
  db: Db,
  orgId: string,
  failedAt: Date,
  now: Date,
  graceDays: number,
): Promise<boolean> {
  if (now < after(failedAt, graceDays)) return false;
  if (!(await markOrgReadOnly(db, orgId, now))) return false;
  await emailSendingPaused(db, orgId);
  return true;
}

/** A declined renewal is recorded, the owner and admins are told, and the grace period may end. */
async function handleDecline(
  db: Db,
  orgId: string,
  reason: { text: string; providerOff?: boolean },
  now: Date,
  timing: Timing,
): Promise<boolean> {
  const { failedAt, count } = await recordPaymentFailure(db, orgId, now);
  await emailPaymentFailed(db, orgId, {
    reason: reason.text,
    ...(reason.providerOff && { providerOff: true }),
    nextTry: nextTry(failedAt, count, timing.retryDays),
    readOnlyOn: after(failedAt, timing.graceDays),
  });
  return pauseIfGraceEnded(db, orgId, failedAt, now, timing.graceDays);
}

/** A switched-off provider is a failed payment for the customer; one that is not set up on this server is an error for staff. */
async function providerIsUsable(
  db: Db,
  sub: DueSubscription,
  now: Date,
  timing: Timing,
  summary: CycleSummary,
): Promise<boolean> {
  if (timing.disabledProviders.includes(sub.provider)) {
    summary.failed += 1;
    const reason = { text: 'The payment provider is switched off', providerOff: true };
    if (await handleDecline(db, sub.orgId, reason, now, timing)) summary.readOnly += 1;
    return false;
  }
  if (isRegistered(sub.provider)) return true;
  summary.errors += 1;
  console.error(`[billing] organisation ${sub.orgId} is on provider "${sub.provider}", which is not set up here`);
  return false;
}

async function processOne(db: Db, sub: DueSubscription, now: Date, timing: Timing, summary: CycleSummary) {
  if (sub.cancelAtPeriodEnd) {
    await endSubscription(db, sub.orgId, now);
    summary.ended += 1;
    return;
  }
  if (isWaiting(sub, now, timing.retryDays)) {
    summary.skipped += 1;
    if (
      !sub.readOnlyAt &&
      sub.paymentFailedAt &&
      (await pauseIfGraceEnded(db, sub.orgId, sub.paymentFailedAt, now, timing.graceDays))
    ) {
      summary.readOnly += 1;
    }
    return;
  }
  if (!(await providerIsUsable(db, sub, now, timing, summary))) return;
  const outcome = await renewSubscription(db, sub.orgId, now);
  if (outcome.ok) {
    summary.renewed += 1;
  } else if (outcome.declined) {
    summary.failed += 1;
    if (await handleDecline(db, sub.orgId, { text: outcome.reason }, now, timing)) summary.readOnly += 1;
  } else {
    summary.skipped += 1;
  }
}

/**
 * The daily billing run. Charges every subscription whose period has ended; a declined charge is tried again on the
 * staff-set retry days; when the grace period ends unpaid the organisation becomes read-only and automatic tries stop.
 * One organisation failing never stops the others. `options` limits the run to one organisation and can replace the staff-set retry and grace days.
 */
export async function runBillingCycle(db: Db, now: Date, options: CycleOptions = {}): Promise<CycleSummary> {
  const summary: CycleSummary = { renewed: 0, failed: 0, readOnly: 0, skipped: 0, errors: 0, ended: 0 };
  // A seat whose removal is due leaves before its renewal is priced, so the next period is not charged for it.
  await applyDueRemovals(db, now, options.orgId);
  // The lock lives as long as this transaction. A second run that starts meanwhile does nothing, because it would work from
  // a list taken before the first run's charges and charge a declined organisation again.
  await db.transaction(async (lock) => {
    if (await tryBillingRunLock(lock, options.orgId ?? 'all')) await runDue(db, now, options, summary);
  });
  return summary;
}

async function runDue(db: Db, now: Date, options: CycleOptions, summary: CycleSummary): Promise<void> {
  const pricing = await getPricing(db);
  const timing = {
    retryDays: options.retryDays ?? pricing.paymentRetryDays,
    graceDays: options.graceDays ?? pricing.paymentGraceDays,
    disabledProviders: await readDisabledProviders(db),
  };
  for (const sub of await listDueSubscriptions(db, now, options.orgId)) {
    try {
      await processOne(db, sub, now, timing, summary);
    } catch (err) {
      summary.errors += 1;
      console.error(`[billing] the run failed for organisation ${sub.orgId}:`, err);
    }
  }
}
