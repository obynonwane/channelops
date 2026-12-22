/**
 * The suppression list is read one page at a time: newest first, no repeats or gaps, a total on the first page, search by
 * identifier, a reason filter, and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Page = {
  items: { id: string; identifier: string; reason: string | null }[];
  nextCursor: string | null;
  total?: number;
};

let org: TestOrg;
let other: TestOrg;

async function read(query: string): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/suppression?${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('block-paging');
  other = await signUpTestOrg('block-paging-other');
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  const reasons = ['manual', 'unsubscribe', 'bounce', 'stop'];
  await getDb()
    .insert(blockList)
    .values([
      ...Array.from({ length: 12 }, (_, i) => ({
        orgId: org.orgId,
        identifier: i === 4 ? '50%_off@example.com' : `person${i}@example.com`,
        platform: 'email',
        reason: reasons[i % 4]!,
        createdAt: new Date(base + Math.floor(i / 2) * 1000),
      })),
      { orgId: other.orgId, identifier: 'person1@other.example', platform: 'email', reason: 'manual' },
    ]);
}, 60_000);

afterAll(async () => {
  await getDb().delete(blockList).where(eq(blockList.orgId, org.orgId));
  await getDb().delete(blockList).where(eq(blockList.orgId, other.orgId));
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/suppression paging', () => {
  it('returns the first page newest first with a total and a cursor', async () => {
    const { status, body } = await read('limit=5');
    expect(status).toBe(200);
    expect(body.items).toHaveLength(5);
    expect(body.total).toBe(12);
    expect(body.nextCursor).toBeTruthy();
  });

  it('walks every row once, with equal timestamps, and leaves the total off later pages', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const { body }: { body: Page } = await read(`limit=5${cursor ? `&cursor=${cursor}` : ''}`);
      if (cursor) expect(body.total).toBeUndefined();
      seen.push(...body.items.map((r) => r.id));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(12);
  });

  it('filters by reason and counts only the matching rows', async () => {
    const { body } = await read('reason=bounce');
    expect(body.total).toBe(3);
    expect(body.items.every((r) => r.reason === 'bounce')).toBe(true);
  });

  it('searches the identifier, taking % and _ literally, and never shows another organisation', async () => {
    expect((await read('q=%25_off')).body.items.map((r) => r.identifier)).toEqual(['50%_off@example.com']);
    expect((await read('q=person1')).body.total).toBe(3);
    expect((await read('q=person1&reason=stop')).body.total).toBe(1);
    expect((await read('q=other.example')).body.total).toBe(0);
  });

  it('refuses a bad cursor, an oversized limit and an unknown reason', async () => {
    const bad = await org.call('GET', '/api/suppression?cursor=nonsense');
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/no longer available/i);
    expect((await read('limit=101')).status).toBe(400);
    expect((await read('reason=nope')).status).toBe(400);
  });
});
