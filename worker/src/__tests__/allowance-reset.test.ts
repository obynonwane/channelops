import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { processAllowanceReset } from '../processors/allowance-reset.js';

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  vi.stubEnv('INTERNAL_API_URL', 'http://api:3001/');
  vi.stubEnv('INTERNAL_JOB_TOKEN', 'secret-token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  mockFetch.mockReset();
});

describe('processAllowanceReset', () => {
  it('asks the api to reset allowances, with the job token', async () => {
    const summary = { reset: 4, created: 1, errors: 0 };
    mockFetch.mockResolvedValue(new Response(JSON.stringify(summary), { status: 200 }));
    await expect(processAllowanceReset()).resolves.toEqual(summary);
    expect(mockFetch).toHaveBeenCalledWith('http://api:3001/internal/credits/reset', {
      method: 'POST',
      headers: { Authorization: 'Bearer secret-token' },
      signal: expect.any(AbortSignal),
    });
  });

  it('fails, so the queue shows it, when the api refuses', async () => {
    mockFetch.mockResolvedValue(new Response('{}', { status: 401 }));
    await expect(processAllowanceReset()).rejects.toThrow(/401/);
  });

  it('fails when the api answers with something that is not a summary', async () => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(processAllowanceReset()).rejects.toThrow(/unexpected/);
  });

  it('fails, and calls nothing, when the address or token is not set', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', '');
    await expect(processAllowanceReset()).rejects.toThrow(/INTERNAL_JOB_TOKEN/);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
