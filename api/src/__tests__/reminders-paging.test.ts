/**
 * The reminders list is read one page at a time: newest first, no repeats or gaps, a total on the first page, search and
 * status filters, Space scoping and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { reminderConfigs, spaces } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

type Page = { reminders: { id: string; title: string; status: string }[]; nextCursor: string | null; total?: number };

let org: TestOrg;
let other: TestOrg;
let member: TestMember;
let secondSpaceId = '';

async function read(query: string): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/reminders?spaceId=${org.spaceId}&${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('rem-paging');
  other = await signUpTestOrg('rem-paging-other');
  member = await addTestMember(org, 'rem-paging-member', 'space_viewer');
  const [second] = await getDb()
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Other team', createdBy: org.userId })
    .returning({ id: spaces.id });
  secondSpaceId = second?.id ?? '';
  await getDb()
    .insert(reminderConfigs)
    .values({
      orgId: org.orgId,
      spaceId: secondSpaceId,
      createdBy: org.userId,
      title: 'Hidden from members',
      message: 'm',
      createdAt: new Date('2026-11-01T10:00:00.000Z'),
    });
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  await getDb()
    .insert(reminderConfigs)
    .values(
      Array.from({ length: 12 }, (_, i) => ({
        orgId: org.orgId,
        spaceId: org.spaceId,
        createdBy: org.userId,
        title: i === 4 ? '50% done check' : `Check ${i}`,
        message: 'Please confirm',
        status: i % 3 === 0 ? 'paused' : 'active',
        createdAt: new Date(base + Math.floor(i / 2) * 1000),
      })),
    );
}, 60_000);

afterAll(async () => {
  await member.remove();
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/reminders paging', () => {
  it('shows a member only the Spaces they belong to', async () => {
    const own = await member.call('GET', '/api/reminders');
    const page = (await own.json()) as Page;
    expect(page.total).toBe(12);
    expect(page.reminders.map((r) => r.title)).not.toContain('Hidden from members');
    const hidden = await member.call('GET', `/api/reminders?spaceId=${secondSpaceId}`);
    expect(hidden.status).toBe(404);
    const admin = await org.call('GET', '/api/reminders?q=hidden');
    expect(((await admin.json()) as Page).total).toBe(1);
  });

  it('returns the first page with a total and a cursor', async () => {
    const { status, body } = await read('limit=5');
    expect(status).toBe(200);
    expect(body.reminders).toHaveLength(5);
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
      seen.push(...body.reminders.map((r) => r.id));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(12);
  });

  it('filters by status and counts only the matching rows', async () => {
    const { body } = await read('status=paused');
    expect(body.total).toBe(4);
    expect(body.reminders.every((r) => r.status === 'paused')).toBe(true);
  });

  it('searches the title, taking % literally, together with the status', async () => {
    expect((await read('q=%25')).body.reminders.map((r) => r.title)).toEqual(['50% done check']);
    expect((await read('q=check 1')).body.total).toBe(3);
    expect((await read('q=check 9&status=paused')).body.total).toBe(1);
  });

  it('reads one Space, and answers not found for a Space the caller cannot see', async () => {
    expect((await read('limit=1')).body.total).toBe(12);
    const hidden = await other.call('GET', `/api/reminders?spaceId=${org.spaceId}`);
    expect(hidden.status).toBe(404);
    const { body } = await (async () => {
      const res = await other.call('GET', '/api/reminders');
      return { body: (await res.json()) as Page };
    })();
    expect(body.reminders).toHaveLength(0);
  });

  it('refuses a bad cursor, an oversized limit and an unknown status', async () => {
    const bad = await org.call('GET', '/api/reminders?cursor=nonsense');
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/no longer available/i);
    expect((await read('limit=101')).status).toBe(400);
    expect((await read('status=nope')).status).toBe(400);
  });
});
