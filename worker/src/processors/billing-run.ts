export type BillingRunResult = { renewed: number; failed: number; readOnly: number; skipped: number; errors: number };

const RUN_TIMEOUT_MS = 15 * 60_000;

function isResult(value: unknown): value is BillingRunResult {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return ['renewed', 'failed', 'readOnly', 'skipped', 'errors'].every((k) => typeof record[k] === 'number');
}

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
    signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`The billing run answered ${res.status}`);
  const body: unknown = await res.json();
  if (!isResult(body)) throw new Error('The billing run answered with something unexpected');
  return body;
}
