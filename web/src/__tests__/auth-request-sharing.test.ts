import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn(async (url: string) => ({
  ok: true,
  status: 200,
  json: async () => (url.includes('get-session') ? { user: { id: 'u1' } } : { orgRole: 'org_owner' }),
}));
vi.stubGlobal('fetch', fetchMock);

import { auth, onboarding } from '../lib/api';

const calls = (part: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(part)).length;

beforeEach(async () => {
  await auth.signOut();
  fetchMock.mockClear();
});

describe('who-am-I requests made close together', () => {
  it('are sent once and every caller gets the answer', async () => {
    const answers = await Promise.all([auth.me(), auth.me(), auth.me()]);
    expect(calls('/api/me')).toBe(1);
    expect(answers.map((a) => a.orgRole)).toEqual(['org_owner', 'org_owner', 'org_owner']);
  });

  it('are shared for the session check too', async () => {
    await Promise.all([auth.session(), auth.session()]);
    expect(calls('get-session')).toBe(1);
  });

  it('are never reused once the first answer has arrived, because the answer may have changed', async () => {
    await auth.me();
    await auth.me();
    expect(calls('/api/me')).toBe(2);
  });

  it('do not join a request that started before a change', async () => {
    const before = auth.me();
    await auth.chooseSpace('space-1');
    const after = auth.me();
    await Promise.all([before, after]);
    expect(calls('/api/me')).toBe(2);
  });

  it('do not join a request that started before sign-in finished', async () => {
    const during = auth.session();
    const signedIn = auth.signIn('a@example.test', 'x');
    await signedIn;
    await auth.session();
    await during;
    expect(calls('get-session')).toBe(2);
  });

  it('do not remember a failure', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({ error: 'Too many requests.' }),
    } as never);
    await expect(auth.me()).rejects.toThrow();
    await auth.me();
    expect(calls('/api/me')).toBe(2);
  });
});

describe('other reads that every page asks for', () => {
  it('are shared only while one is running, so a finished answer is never reused', async () => {
    await Promise.all([onboarding.status('s1'), onboarding.status('s1'), onboarding.status('s1')]);
    expect(calls('/api/onboarding/status?spaceId=s1')).toBe(1);
    await onboarding.status('s1');
    expect(calls('/api/onboarding/status?spaceId=s1')).toBe(2);
  });

  it('are not shared across different Spaces', async () => {
    await Promise.all([onboarding.status('s1'), onboarding.status('s2')]);
    expect(calls('/api/onboarding/status?spaceId=s1')).toBe(1);
    expect(calls('/api/onboarding/status?spaceId=s2')).toBe(1);
  });
});
