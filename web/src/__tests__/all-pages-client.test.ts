import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { spaces, team } from '../lib/api';
import { readAllPages } from '../lib/read-all-pages';

const fetchMock = vi.fn();
const json = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('whole-list reads', () => {
  it('team.members and spaces.list read every page, 100 at a time, and keep the Space count', async () => {
    fetchMock
      .mockReturnValueOnce(json({ members: [{ id: 'm1' }], nextCursor: 'n', total: 2 }))
      .mockReturnValueOnce(json({ members: [{ id: 'm2' }], nextCursor: null }))
      .mockReturnValueOnce(json({ spaces: [{ id: 's1' }], activeSpaceCount: 2, nextCursor: 'n' }))
      .mockReturnValueOnce(json({ spaces: [{ id: 's2' }], activeSpaceCount: 2, nextCursor: null }));
    expect((await team.members()).members.map((m) => m.id)).toEqual(['m1', 'm2']);
    const mine = await spaces.list();
    expect(mine.spaces.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(mine.activeSpaceCount).toBe(2);
    expect(String(fetchMock.mock.calls[0]![0])).toContain('limit=100');
    expect(String(fetchMock.mock.calls[1]![0])).toContain('cursor=n');
  });

  it('says so, rather than returning part of a list, past 50 pages', async () => {
    const page = vi.fn(() => Promise.resolve({ rows: [1], nextCursor: 'again' }));
    await expect(readAllPages(page, (p) => p.rows)).rejects.toThrow(/more rows/);
    expect(page).toHaveBeenCalledTimes(50);
  });
});
