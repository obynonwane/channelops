import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const add = vi.fn();
const getJob = vi.fn();
vi.mock('../queues.js', () => ({ smokeQueue: { add, getJob } }));

const { smokeRoute } = await import('../routes/smoke.js');

const call = (method: string, path: string, headers: Record<string, string> = {}) =>
  smokeRoute.fetch(new Request(`http://localhost${path}`, { method, headers }));

describe('smoke route', () => {
  beforeEach(() => {
    add.mockReset();
    getJob.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is a 404 unless SMOKE_TEST_ENABLED=true', async () => {
    vi.stubEnv('SMOKE_TEST_ENABLED', '');
    vi.stubEnv('SMOKE_TEST_TOKEN', 'tok');
    const res = await call('POST', '/ping', { 'x-smoke-token': 'tok' });
    expect(res.status).toBe(404);
    expect(add).not.toHaveBeenCalled();
  });

  it('rejects a missing or wrong token', async () => {
    vi.stubEnv('SMOKE_TEST_ENABLED', 'true');
    vi.stubEnv('SMOKE_TEST_TOKEN', 'tok');
    expect((await call('POST', '/ping')).status).toBe(403);
    expect((await call('POST', '/ping', { 'x-smoke-token': 'nope' })).status).toBe(403);
    expect(add).not.toHaveBeenCalled();
  });

  it('refuses everything when no token is configured', async () => {
    vi.stubEnv('SMOKE_TEST_ENABLED', 'true');
    vi.stubEnv('SMOKE_TEST_TOKEN', '');
    expect((await call('POST', '/ping', { 'x-smoke-token': '' })).status).toBe(403);
  });

  it('enqueues a ping on the smoke queue and returns its id', async () => {
    vi.stubEnv('SMOKE_TEST_ENABLED', 'true');
    vi.stubEnv('SMOKE_TEST_TOKEN', 'tok');
    add.mockResolvedValue(undefined);
    const res = await call('POST', '/ping', { 'x-smoke-token': 'tok' });
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: string };
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(add).toHaveBeenCalledWith(
      'ping',
      expect.objectContaining({ sentAt: expect.any(String) }),
      expect.objectContaining({ jobId: id, attempts: 1 }),
    );
  });

  it('reports the worker result once the job completed', async () => {
    vi.stubEnv('SMOKE_TEST_ENABLED', 'true');
    vi.stubEnv('SMOKE_TEST_TOKEN', 'tok');
    getJob.mockResolvedValue({ getState: async () => 'completed', returnvalue: { processedBy: 'worker-1' } });
    const res = await call('GET', '/ping/abc', { 'x-smoke-token': 'tok' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'completed', result: { processedBy: 'worker-1' } });
  });

  it('reports waiting without a result, and 404 for an unknown id', async () => {
    vi.stubEnv('SMOKE_TEST_ENABLED', 'true');
    vi.stubEnv('SMOKE_TEST_TOKEN', 'tok');
    getJob.mockResolvedValueOnce({ getState: async () => 'waiting', returnvalue: undefined });
    expect(await (await call('GET', '/ping/abc', { 'x-smoke-token': 'tok' })).json()).toEqual({ state: 'waiting' });
    getJob.mockResolvedValueOnce(undefined);
    expect((await call('GET', '/ping/zzz', { 'x-smoke-token': 'tok' })).status).toBe(404);
  });
});
