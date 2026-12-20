import { describe, it, expect, vi } from 'vitest';

const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
vi.stubGlobal('fetch', fetchMock);

import { auth } from '../lib/api';

describe('auth.signOut', () => {
  it('sends a valid JSON body, because the sign-out route refuses a JSON request with an empty body', async () => {
    await auth.signOut();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { method: string; body?: string }];
    expect(url).toContain('/api/auth/sign-out');
    expect(init.method).toBe('POST');
    expect(typeof init.body).toBe('string');
    expect(() => JSON.parse(init.body as string)).not.toThrow();
  });
});
