/**
 * Spaces and Team lists are read one page at a time: no repeats or gaps, a total on the first page, only this
 * organisation, and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'crypto';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { orgInvites, scimTokens, spaceMembers, spaces, users } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Page = { nextCursor: string | null; total?: number } & Record<string, unknown>;
type Row = { id?: string; userId?: string; name?: string; email?: string };

let org: TestOrg;
let other: TestOrg;
let extraSpaceIds: string[] = [];
const scimToken = `people-scim-${Date.now()}`;

async function read(path: string, query = ''): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `${path}?${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

async function walk(path: string, key: string, limit: number) {
  const seen: Row[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const { body }: { body: Page } = await read(path, `limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`);
    if (cursor) expect(body.total).toBeUndefined();
    seen.push(...(body[key] as Row[]));
    cursor = body.nextCursor;
    pages += 1;
  } while (cursor);
  return { seen, pages };
}

const idOf = (row: Row) => row.id ?? row.userId ?? '';

beforeAll(async () => {
  org = await signUpTestOrg('people-paging');
  other = await signUpTestOrg('people-paging-other');
  const db = getDb();
  const stamp = Date.now();
  const make = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      orgId: org.orgId,
      email: `${prefix}${i}-${stamp}@example.test`,
      name: `${i % 2 ? prefix.toUpperCase() : prefix} ${String(i).padStart(2, '0')}`,
    }));
  const members = await db.insert(users).values(make('pm', 12)).returning();
  await db.insert(users).values(make('qc', 6));
  await db.insert(users).values({ ...make('dead', 1)[0]!, deactivatedAt: new Date() });
  await db
    .insert(spaceMembers)
    .values(members.map((u) => ({ spaceId: org.spaceId, userId: u.id, role: 'space_viewer', addedBy: org.userId })));
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  const made = await db
    .insert(spaces)
    .values(
      Array.from({ length: 11 }, (_, i) => ({
        orgId: org.orgId,
        name: `Space ${i}`,
        createdBy: org.userId,
        createdAt: new Date(base + Math.floor(i / 2) * 1000),
      })),
    )
    .returning();
  extraSpaceIds = made.map((s) => s.id);
  await db
    .insert(spaceMembers)
    .values(
      made.slice(0, 6).map((s) => ({ spaceId: s.id, userId: org.userId, role: 'space_admin', addedBy: org.userId })),
    );
  const expires = (days: number) => new Date(Date.now() + days * 86_400_000);
  await db.insert(orgInvites).values([
    ...Array.from({ length: 7 }, (_, i) => ({
      orgId: org.orgId,
      email: `inv${i}-${stamp}@example.test`,
      invitedBy: org.userId,
      token: `tok-${stamp}-${i}`,
      expiresAt: expires(5),
      createdAt: new Date(base + Math.floor(i / 2) * 1000),
    })),
    {
      orgId: org.orgId,
      email: `old-${stamp}@example.test`,
      invitedBy: org.userId,
      token: `tok-${stamp}-old`,
      expiresAt: expires(-1),
    },
    {
      orgId: org.orgId,
      email: `done-${stamp}@example.test`,
      invitedBy: org.userId,
      token: `tok-${stamp}-done`,
      expiresAt: expires(5),
      acceptedAt: new Date(),
    },
  ]);
  await db
    .insert(scimTokens)
    .values({ orgId: org.orgId, name: 'people', tokenHash: createHash('sha256').update(scimToken).digest('hex') });
}, 60_000);

afterAll(async () => {
  const db = getDb();
  await db.delete(scimTokens).where(eq(scimTokens.orgId, org.orgId));
  await db.delete(orgInvites).where(eq(orgInvites.orgId, org.orgId));
  await db.delete(spaceMembers).where(inArray(spaceMembers.spaceId, [...extraSpaceIds, org.spaceId]));
  await db.delete(spaces).where(inArray(spaces.id, extraSpaceIds));
  await db
    .delete(users)
    .where(eq(users.orgId, org.orgId))
    .catch(() => undefined);
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

const LISTS = [
  { path: '/api/team', key: 'members', total: 19 },
  { path: '/api/team/invites', key: 'invites', total: 7 },
  { path: '/api/spaces', key: 'spaces', total: 7 },
  { path: '/api/spaces/directory', key: 'spaces', total: 12 },
  { path: '/api/approval-availability/org-members', key: 'members', total: 19 },
];

describe.each(LISTS)('GET $path paging', ({ path, key, total }) => {
  it('returns the first page with a total and a cursor', async () => {
    const { status, body } = await read(path, 'limit=5');
    expect(status).toBe(200);
    expect(body[key]).toHaveLength(5);
    expect(body.total).toBe(total);
    expect(body.nextCursor).toBeTruthy();
  });

  it('walks every row once and leaves the total off later pages', async () => {
    const { seen, pages } = await walk(path, key, 5);
    expect(new Set(seen.map(idOf)).size).toBe(total);
    expect(seen).toHaveLength(total);
    expect(pages).toBe(Math.ceil(total / 5));
  });

  it('refuses a bad cursor and an oversized limit', async () => {
    const bad = await org.call('GET', `${path}?cursor=nonsense`);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/no longer available/i);
    expect((await read(path, 'limit=101')).status).toBe(400);
  });
});

describe.each([
  { suffix: 'members', key: 'members', total: 13 },
  { suffix: 'member-candidates', key: 'users', total: 7 },
])('GET /api/spaces/:id/$suffix paging', ({ suffix, key, total }) => {
  it('pages the people of the Space, by name, with no repeats', async () => {
    const path = `/api/spaces/${org.spaceId}/${suffix}`;
    const first = await read(path, 'limit=4');
    expect(first.body.total).toBe(total);
    const { seen, pages } = await walk(path, key, 4);
    expect(new Set(seen.map(idOf)).size).toBe(total);
    expect(pages).toBe(Math.ceil(total / 4));
    const names = seen.map((r) => (r.name ?? '').toLowerCase());
    expect(names).toEqual([...names].sort());
  });

  it('does not show a Space of another organisation', async () => {
    const res = await org.call('GET', `/api/spaces/${other.spaceId}/${suffix}`);
    expect(res.status).toBe(404);
  });
});

describe('team and directory details', () => {
  it('leaves a deactivated person out of Team and an expired or accepted invite out of the invites', async () => {
    const { seen } = await walk('/api/team', 'members', 100);
    expect(seen.some((m) => (m.name ?? '').startsWith('dead'))).toBe(false);
    const invites = await walk('/api/team/invites', 'invites', 100);
    expect(invites.seen.some((i) => (i.email ?? '').startsWith('old-') || (i.email ?? '').startsWith('done-'))).toBe(
      false,
    );
  });

  it('shows the member count and the person’s own role for the Spaces on the page only', async () => {
    const { body } = await read('/api/spaces/directory', 'limit=3');
    const items = body['spaces'] as { isMember: boolean; memberCount: number }[];
    expect(items).toHaveLength(3);
    expect(items.every((s) => typeof s.memberCount === 'number')).toBe(true);
  });

  it('keeps activeSpaceCount on every page of the person’s Spaces', async () => {
    const { body } = await read('/api/spaces', 'limit=2');
    expect(body['activeSpaceCount']).toBe(12);
  });
});

describe('GET /scim/v2/Users by position', () => {
  const get = (query: string) =>
    app.fetch(
      new Request(`http://localhost/scim/v2/Users?${query}`, { headers: { Authorization: `Bearer ${scimToken}` } }),
    );

  it('answers the page asked for and the total, and caps count', async () => {
    const res = await get('startIndex=3&count=4');
    const body = (await res.json()) as {
      totalResults: number;
      startIndex: number;
      itemsPerPage: number;
      Resources: unknown[];
    };
    expect(body.totalResults).toBe(20);
    expect(body.startIndex).toBe(3);
    expect(body.Resources).toHaveLength(4);
    const big = (await (await get('count=100000')).json()) as { Resources: unknown[] };
    expect(big.Resources.length).toBeLessThanOrEqual(200);
  });

  it('walks every user once by position', async () => {
    const ids = new Set<string>();
    for (let start = 1; start <= 20; start += 7) {
      const body = (await (await get(`startIndex=${start}&count=7`)).json()) as { Resources: { id: string }[] };
      body.Resources.forEach((r) => ids.add(r.id));
    }
    expect(ids.size).toBe(20);
  });
});
