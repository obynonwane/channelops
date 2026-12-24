import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const where = vi.fn();
const db = { select: () => ({ from: () => ({ where }) }) } as never;

const { resolveLook, clearLookCache } = await import('../lib/via-connection.js');
const ids = { orgId: 'org-1', connectionId: 'conn-1', spaceId: null };
const org = { displayName: 'Org', logoUrl: null };

beforeEach(() => {
  clearLookCache();
  where.mockReset();
  where.mockResolvedValue([{ spaceId: null, displayName: 'Bot', logoUrl: null }]);
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('resolveLook cache', () => {
  it('reads the looks of a bot once for several channels', async () => {
    const first = await resolveLook(db, ids, org);
    const second = await resolveLook(db, ids, org);
    expect(first.displayName).toBe('Bot');
    expect(second).toEqual(first);
    expect(where).toHaveBeenCalledTimes(1);
  });

  it('reads again after the cache has expired', async () => {
    await resolveLook(db, ids, org);
    vi.advanceTimersByTime(31_000);
    await resolveLook(db, ids, org);
    expect(where).toHaveBeenCalledTimes(2);
  });

  it('keeps one bot apart from another', async () => {
    await resolveLook(db, ids, org);
    await resolveLook(db, { ...ids, connectionId: 'conn-2' }, org);
    expect(where).toHaveBeenCalledTimes(2);
  });
});
