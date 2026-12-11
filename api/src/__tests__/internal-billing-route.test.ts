/** The route the worker calls to start the billing run. The run itself is covered in billing-cycle.test.ts. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';

const cycle = vi.hoisted(() => vi.fn());
vi.mock('../services/billing-cycle.js', () => ({ runBillingCycle: cycle }));

const run = (token?: string) =>
  app.fetch(
    new Request('http://localhost/internal/billing/run', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  cycle.mockReset();
});

describe('POST /internal/billing/run', () => {
  it('is switched off until a job token is set', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', '');
    expect((await run('anything')).status).toBe(404);
    expect(cycle).not.toHaveBeenCalled();
  });

  it('refuses a missing or wrong token without running anything', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', 'job-secret-for-tests');
    expect((await run()).status).toBe(401);
    expect((await run('nope')).status).toBe(401);
    expect(cycle).not.toHaveBeenCalled();
  });

  it('runs billing for the right token and returns the summary', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', 'job-secret-for-tests');
    const summary = { renewed: 1, failed: 0, readOnly: 0, skipped: 2, errors: 0 };
    cycle.mockResolvedValue(summary);
    const res = await run('job-secret-for-tests');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(summary);
  });
});
