import { describe, expect, it } from 'vitest';
import { cursorOf, decodeCursor, encodeCursor, escapeLike, MAX_PAGE_SIZE, pageOf, pageQuery } from '../lib/paging.js';

describe('paging helper', () => {
  it('round-trips a cursor', () => {
    const cursor = { v: '2026-12-22 10:00:00.123456+00', id: 'abc' };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it('rejects malformed cursors', () => {
    expect(decodeCursor('not base64 json')).toBeUndefined();
    expect(decodeCursor(Buffer.from('[1]').toString('base64url'))).toBeUndefined();
    expect(decodeCursor(Buffer.from('{"v":1,"id":"x"}').toString('base64url'))).toBeUndefined();
    expect(cursorOf('###')).toBe('bad');
    expect(cursorOf(undefined)).toBeUndefined();
  });

  it('bounds the page size and the cursor length', () => {
    expect(pageQuery.parse({}).limit).toBe(50);
    expect(pageQuery.safeParse({ limit: '0' }).success).toBe(false);
    expect(pageQuery.safeParse({ limit: String(MAX_PAGE_SIZE + 1) }).success).toBe(false);
    expect(pageQuery.safeParse({ cursor: 'x'.repeat(4001) }).success).toBe(false);
  });

  it('reads one extra row to know there is a next page', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const first = pageOf(rows, 2, (r) => `v-${r.id}`);
    expect(first.items.map((r) => r.id)).toEqual(['a', 'b']);
    expect(decodeCursor(first.nextCursor ?? '')).toEqual({ v: 'v-b', id: 'b' });
    expect(pageOf(rows.slice(0, 2), 2, (r) => r.id).nextCursor).toBeNull();
    expect(pageOf([], 2, (r: { id: string }) => r.id)).toEqual({ items: [], nextCursor: null });
  });

  it('escapes LIKE characters', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});
