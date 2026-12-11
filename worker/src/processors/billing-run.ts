import { callInternalJob, hasNumbers } from '../lib/internal-job.js';

export type BillingRunResult = { renewed: number; failed: number; readOnly: number; skipped: number; errors: number };

export async function processBillingRun(): Promise<BillingRunResult> {
  const body = await callInternalJob('/internal/billing/run', 'billing run');
  if (!hasNumbers(body, ['renewed', 'failed', 'readOnly', 'skipped', 'errors'])) {
    throw new Error('The billing run answered with something unexpected');
  }
  return body as BillingRunResult;
}
