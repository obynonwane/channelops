/**
 * The audit log keeps limit and offset for older callers and adds a cursor: newest first, no repeats or gaps while new
 * entries arrive, `%` and `_` in the search taken literally, and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { auditLog } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Page = { entries: { id: string; action: string }[]; nextCursor: string | null; limit: number; offset: number };

let org: TestOrg;

async function read(query: string): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/audit?spaceId=${org.spaceId}&${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('audit-paging');
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  await getDb()
    .insert(auditLog)
    .values(
      Array.from({ length: 12 }, (_, i) => ({
        orgId: org.orgId,
        spaceId: org.spaceId,
        actorId: org.userId,
        action: i === 4 ? 'a%b.done' : `thing.${i}`,
        createdAt: new Date(base + Math.floor(i / 2) * 1000),
      })),
    );
}, 60_000);

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/audit paging', () => {
  it('walks every entry once by cursor, with equal timestamps', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const { body }: { body: Page } = await read(`limit=5${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...body.entries.map((e) => e.id));
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
  });

  it('does not repeat a row when a newer entry arrives between pages', async () => {
    const first = await read('limit=5');
    await getDb()
      .insert(auditLog)
      .values({ orgId: org.orgId, spaceId: org.spaceId, actorId: org.userId, action: 'late.arrival' });
    const second = await read(`limit=5&cursor=${first.body.nextCursor}`);
    const ids = new Set(first.body.entries.map((e) => e.id));
    expect(second.body.entries.some((e) => ids.has(e.id))).toBe(false);
  });

  it('still answers limit and offset for older callers, with no cursor when the page is the last', async () => {
    const { body } = await read('limit=5&offset=10');
    expect(body.entries.length).toBeGreaterThan(0);
    expect(body.offset).toBe(10);
    expect(body.nextCursor).toBeNull();
  });

  it('searches the action, taking % literally', async () => {
    const { body } = await read('search=a%25b');
    expect(body.entries.map((e) => e.action)).toEqual(['a%b.done']);
  });

  it('refuses a bad cursor', async () => {
    expect((await read('cursor=nonsense')).status).toBe(400);
  });

  it('refuses input that is not a number, is too long or is not an id', async () => {
    expect((await read('offset=abc')).status).toBe(400);
    expect((await read('offset=-5')).status).toBe(400);
    expect((await read(`search=${'x'.repeat(101)}`)).status).toBe(400);
    expect((await read('spaceId=not-an-id')).status).toBe(400);
  });
});
