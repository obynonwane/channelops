/** The route the worker calls to start the allowance reset. The reset itself is covered in allowance.test.ts. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';

const reset = vi.hoisted(() => vi.fn());
const sweep = vi.hoisted(() => vi.fn());
vi.mock('../services/credit-holds.js', () => ({ releaseOrphanedHolds: sweep }));
vi.mock('../services/allowance.js', async (original) => ({
  ...(await original<typeof import('../services/allowance.js')>()),
  resetDueAllowances: reset,
}));

const run = (token?: string) =>
  app.fetch(
    new Request('http://localhost/internal/credits/reset', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  reset.mockReset();
  sweep.mockReset();
});

describe('POST /internal/credits/reset', () => {
  it('is switched off until a job token is set', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', '');
    expect((await run('anything')).status).toBe(404);
    expect(reset).not.toHaveBeenCalled();
  });

  it('refuses a missing or wrong token without running anything', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', 'job-secret-for-tests');
    expect((await run()).status).toBe(401);
    expect((await run('nope')).status).toBe(401);
    expect(reset).not.toHaveBeenCalled();
  });

  it('runs the reset for the right token and returns the summary', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', 'job-secret-for-tests');
    const summary = { reset: 3, created: 1, errors: 0 };
    reset.mockResolvedValue(summary);
    sweep.mockResolvedValue(2);
    const res = await run('job-secret-for-tests');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...summary, holdsReleased: 2 });
  });
});
