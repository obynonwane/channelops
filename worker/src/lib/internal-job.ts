const RUN_TIMEOUT_MS = 15 * 60_000;

/**
 * The api holds the logic, so the worker only starts a job there. A missing setting is reported, not skipped quietly,
 * so a deploy that forgot it shows up in the queue's failures.
 */
export async function callInternalJob(path: string, label: string): Promise<Record<string, unknown>> {
  const base = process.env['INTERNAL_API_URL'];
  const token = process.env['INTERNAL_JOB_TOKEN'];
  if (!base || !token) throw new Error(`INTERNAL_API_URL and INTERNAL_JOB_TOKEN must be set to run ${label}`);
  const res = await fetch(`${base.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`The ${label} answered ${res.status}`);
  const body: unknown = await res.json();
  if (typeof body !== 'object' || body === null) throw new Error(`The ${label} answered with something unexpected`);
  return Object.fromEntries(Object.entries(body));
}

export function hasNumbers(body: Record<string, unknown>, keys: string[]): boolean {
  return keys.every((k) => typeof body[k] === 'number');
}
