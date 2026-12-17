import { describe, it, expect, vi, afterEach } from 'vitest';
import { req } from '../lib/api';

const failWith = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, statusText: 'Bad', json: async () => body }));
afterEach(() => vi.unstubAllGlobals());

describe('req errors', () => {
  it('uses a text error as it is', async () => {
    failWith(400, { error: 'Bot token is required' });
    await expect(req('/x')).rejects.toThrow('Bot token is required');
  });

  it('uses the first reason of a failed input check instead of [object Object]', async () => {
    failWith(400, { success: false, error: { name: 'ZodError', issues: [{ message: 'Must be a valid URL' }] } });
    await expect(req('/x')).rejects.toThrow('Must be a valid URL');
  });

  it('uses a plain sentence for an input check with no reason', async () => {
    failWith(400, { success: false, error: { name: 'ZodError' } });
    await expect(req('/x')).rejects.toThrow('Some details are not valid');
  });
});
