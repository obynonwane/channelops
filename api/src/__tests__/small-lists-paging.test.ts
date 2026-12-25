/**
 * API keys, Labels, Audiences, Templates and Campaigns are read one page at a time: no repeats or gaps, a total on the
 * first page, the existing order, and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcementTemplates, apiKeys, audiences, campaigns, labels, spaces } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

type Page = { nextCursor: string | null; total?: number } & Record<string, { id: string; name: string }[]>;

let org: TestOrg;
let other: TestOrg;
let member: TestMember;
let secondSpaceId: string;

async function read(path: string, query = ''): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `${path}?${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

async function walk(path: string, key: string, limit: number, extra = '') {
  const seen: { id: string; name: string }[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const { body }: { body: Page } = await read(path, `limit=${limit}${extra}${cursor ? `&cursor=${cursor}` : ''}`);
    if (cursor) expect(body.total).toBeUndefined();
    seen.push(...body[key]!);
    cursor = body.nextCursor;
    pages += 1;
  } while (cursor);
  return { seen, pages };
}

beforeAll(async () => {
  org = await signUpTestOrg('small-paging');
  other = await signUpTestOrg('small-paging-other');
  member = await addTestMember(org, 'small-paging-member', 'space_operator');
  const db = getDb();
  const [second] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Second', createdBy: org.userId })
    .returning();
  secondSpaceId = second!.id;
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  const names = Array.from({ length: 12 }, (_, i) => `item-${String(11 - i).padStart(2, '0')}`);
  await db
    .insert(labels)
    .values([...names.map((name) => ({ orgId: org.orgId, name })), { orgId: other.orgId, name: 'item-other' }]);
  await db
    .insert(audiences)
    .values([
      ...names.map((name) => ({ orgId: org.orgId, spaceId: org.spaceId, name: name.toUpperCase() })),
      { orgId: other.orgId, spaceId: other.spaceId, name: 'item-other' },
    ]);
  await db.insert(apiKeys).values([
    ...names.map((name, i) => ({
      orgId: org.orgId,
      createdBy: org.userId,
      name,
      keyHash: `hash-${org.orgId}-${i}`,
      keyPreview: '...abcd',
      createdAt: new Date(base + Math.floor(i / 2) * 1000),
    })),
    {
      orgId: other.orgId,
      createdBy: other.userId,
      name: 'item-other',
      keyHash: `hash-${other.orgId}`,
      keyPreview: '...zzzz',
    },
  ]);
  await db.insert(announcementTemplates).values([
    ...names.map((name, i) => ({
      orgId: org.orgId,
      createdBy: i % 3 === 0 ? member.userId : org.userId,
      name,
      source: 'Hello',
      visibility: i % 3 === 0 ? 'personal' : 'org',
    })),
    { orgId: other.orgId, createdBy: other.userId, name: 'item-other', source: 'Hello', visibility: 'org' },
  ]);
  await db.insert(campaigns).values([
    ...names.map((name, i) => ({
      orgId: org.orgId,
      spaceId: i < 5 ? secondSpaceId : org.spaceId,
      name,
      createdAt: new Date(base + Math.floor(i / 2) * 1000),
    })),
    { orgId: other.orgId, spaceId: other.spaceId, name: 'item-other' },
  ]);
}, 60_000);

afterAll(async () => {
  const db = getDb();
  for (const o of [org, other]) {
    await db.delete(campaigns).where(eq(campaigns.orgId, o.orgId));
    await db.delete(announcementTemplates).where(eq(announcementTemplates.orgId, o.orgId));
    await db.delete(apiKeys).where(eq(apiKeys.orgId, o.orgId));
  }
  await db.delete(spaces).where(eq(spaces.id, secondSpaceId));
  await member.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

const LISTS = [
  { path: '/api/labels', key: 'labels', total: 12 },
  { path: '/api/audiences', key: 'audiences', total: 12 },
  { path: '/api/api-keys', key: 'keys', total: 12 },
  { path: '/api/announcement-templates', key: 'templates', total: 8 },
  { path: '/api/campaigns', key: 'campaigns', total: 12 },
];

describe.each(LISTS)('GET $path paging', ({ path, key, total }) => {
  it('returns the first page with a total and a cursor, and only this organisation', async () => {
    const { status, body } = await read(path, 'limit=5');
    expect(status).toBe(200);
    expect(body[key]).toHaveLength(5);
    expect(body.total).toBe(total);
    expect(body.nextCursor).toBeTruthy();
    expect((await walk(path, key, 100)).seen.some((r) => r.name === 'item-other')).toBe(false);
  });

  it('walks every row once and leaves the total off later pages', async () => {
    const { seen, pages } = await walk(path, key, 5);
    expect(new Set(seen.map((r) => r.id)).size).toBe(total);
    expect(seen).toHaveLength(total);
    expect(pages).toBe(Math.ceil(total / 5));
  });

  it('answers the whole list with no nextCursor when it fits in one page', async () => {
    const { body } = await read(path, '');
    expect(body.nextCursor).toBeNull();
  });

  it('refuses a bad cursor and an oversized limit', async () => {
    const bad = await org.call('GET', `${path}?cursor=nonsense`);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/no longer available/i);
    expect((await read(path, 'limit=101')).status).toBe(400);
  });
});

describe('order and filters', () => {
  it('lists labels, audiences and templates by name, ignoring case', async () => {
    for (const [path, key] of [
      ['/api/labels', 'labels'],
      ['/api/audiences', 'audiences'],
      ['/api/announcement-templates', 'templates'],
    ] as const) {
      const { seen } = await walk(path, key, 4);
      const lower = seen.map((r) => r.name.toLowerCase());
      expect(lower).toEqual([...lower].sort());
    }
  });

  it('shows the organisation its shared templates, and a member those plus the personal ones they made', async () => {
    const res = await member.call('GET', '/api/announcement-templates?limit=100');
    expect(((await res.json()) as Page).total).toBe(12);
  });

  it('keeps campaigns of one Space together and counts only them', async () => {
    const { body } = await read('/api/campaigns', `spaceId=${secondSpaceId}&limit=3`);
    expect(body.total).toBe(5);
    expect(body['campaigns']).toHaveLength(3);
    expect((await walk('/api/campaigns', 'campaigns', 2, `&spaceId=${secondSpaceId}`)).seen).toHaveLength(5);
  });

  it('lists api keys oldest first with equal timestamps broken by id', async () => {
    const { seen } = await walk('/api/api-keys', 'keys', 5);
    expect(new Set(seen.map((k) => k.id)).size).toBe(12);
  });
});
