import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
vi.stubGlobal('fetch', fetchMock);

import { auth, req } from '../lib/api';

type Sent = { url: string; method: string; body?: string };

function lastSent(): Sent {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { method: string; body?: string }];
  return { url, method: init.method, ...(init.body !== undefined && { body: init.body }) };
}

function expectValidJsonBody(sent: Sent) {
  expect(typeof sent.body).toBe('string');
  expect(() => JSON.parse(sent.body as string)).not.toThrow();
}

beforeEach(() => fetchMock.mockClear());

describe('a POST with nothing to send', () => {
  it('sign out sends a valid JSON body, because the sign-out route refuses a JSON request with an empty body', async () => {
    await auth.signOut();
    const sent = lastSent();
    expect(sent.url).toContain('/api/auth/sign-out');
    expect(sent.method).toBe('POST');
    expectValidJsonBody(sent);
  });

  it('any body-less POST to the auth routes does too', async () => {
    await req('/api/auth/two-factor/generate-backup-codes', { method: 'POST' });
    expectValidJsonBody(lastSent());
  });
});
