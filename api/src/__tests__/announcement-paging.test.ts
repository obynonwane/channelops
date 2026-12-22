/**
 * The announcements list is read one page at a time: newest first, no repeats or gaps, a total on the first page,
 * search and status filters, Space scoping and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Row = { id: string; title: string; status: string; deliveredCount: number };
type Page = { announcements: Row[]; nextCursor: string | null; total?: number };

let org: TestOrg;
let other: TestOrg;

async function read(query: string): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/announcements?${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('ann-paging');
  other = await signUpTestOrg('ann-paging-other');
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  const rows = Array.from({ length: 12 }, (_, i) => ({
    orgId: org.orgId,
    spaceId: org.spaceId,
    createdBy: org.userId,
    title: i === 4 ? '50% off week' : i === 5 ? '50 percent off' : `Update ${i}`,
    source: 'Hello',
    status: i % 3 === 0 ? 'draft' : 'sent',
    createdAt: new Date(base + Math.floor(i / 2) * 1000),
  }));
  await getDb().insert(announcements).values(rows);
}, 60_000);

afterAll(async () => {
  await getDb().delete(announcements).where(eq(announcements.orgId, org.orgId));
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/announcements paging', () => {
  it('returns the first page with a total and a cursor', async () => {
    const { status, body } = await read('limit=5');
    expect(status).toBe(200);
    expect(body.announcements).toHaveLength(5);
    expect(body.total).toBe(12);
    expect(body.nextCursor).toBeTruthy();
    expect(body.announcements[0]).toHaveProperty('deliveredCount');
  });

  it('walks every row once, with equal timestamps, and leaves the total off later pages', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const { body }: { body: Page } = await read(`limit=5${cursor ? `&cursor=${cursor}` : ''}`);
      if (cursor) expect(body.total).toBeUndefined();
      seen.push(...body.announcements.map((r) => r.id));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
  });

  it('filters by status and counts only the matching rows', async () => {
    const { body } = await read('status=draft');
    expect(body.total).toBe(4);
    expect(body.announcements.every((r) => r.status === 'draft')).toBe(true);
  });

  it('searches the title and treats % as a plain character', async () => {
    expect((await read('q=Update')).body.total).toBe(10);
    const { body } = await read('q=50%25');
    expect(body.announcements.map((r) => r.title)).toEqual(['50% off week']);
  });

  it('combines search and status', async () => {
    const { body } = await read('q=Update&status=draft');
    expect(body.total).toBe(4);
  });

  it('refuses a cursor it cannot read and a limit out of range', async () => {
    expect((await read('cursor=nonsense')).status).toBe(400);
    const wellFormed = Buffer.from(JSON.stringify({ v: 'x', id: '11111111-1111-4111-8111-111111111111' })).toString(
      'base64url',
    );
    expect((await read(`cursor=${wellFormed}`)).status).toBe(400);
    expect((await read('limit=101')).status).toBe(400);
    expect((await read('status=archived')).status).toBe(400);
  });

  it('answers not found for a Space of another organisation', async () => {
    expect((await read(`spaceId=${other.spaceId}`)).status).toBe(404);
  });

  it('shows nothing of this organisation to another one', async () => {
    const res = await other.call('GET', '/api/announcements');
    expect(((await res.json()) as Page).total).toBe(0);
  });
});
