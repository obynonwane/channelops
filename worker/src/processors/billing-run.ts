export type BillingRunResult = { renewed: number; failed: number; readOnly: number; skipped: number; errors: number };

/**
 * The api holds the payment providers, so the worker only starts the run. A missing setting is reported, not skipped
 * quietly, so a deploy that forgot it shows up in the queue's failures.
 */
export async function processBillingRun(): Promise<BillingRunResult> {
  const base = process.env['INTERNAL_API_URL'];
  const token = process.env['INTERNAL_JOB_TOKEN'];
  if (!base || !token) throw new Error('INTERNAL_API_URL and INTERNAL_JOB_TOKEN must be set to run billing');
  const res = await fetch(`${base.replace(/\/+$/, '')}/internal/billing/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`The billing run answered ${res.status}`);
  return (await res.json()) as BillingRunResult;
}
