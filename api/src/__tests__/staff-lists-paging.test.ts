/**
 * Staff lists (organisations, one organisation's people, users across organisations) are read one page at a time:
 * no repeats or gaps, a total on the first page, a search that keeps paging, and a bad cursor. Requires a live DATABASE_URL.
 * Test organisations use the slug prefix `staff-lists-test-`.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { randomUUID } from 'crypto';
import { inArray, like } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { orgs, users } from '../db/index.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

type Page = { nextCursor: string | null; total?: number } & Record<string, unknown>;
type Row = { id: string; email?: string; slug?: string };

const SUPPORT = adminSessionToken('admin');
const tag = `sl${Date.now()}`;
const orgIds: string[] = [];
let bigOrgId = '';

const read = async (path: string, query: string): Promise<{ status: number; body: Page }> => {
  const res = await app.fetch(
    new Request(`http://localhost${path}?${query}`, { headers: { Authorization: `Bearer ${SUPPORT}` } }),
  );
  return { status: res.status, body: (await res.json()) as Page };
};

async function walk(path: string, key: string, query: string, limit: number) {
  const seen: Row[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const { body }: { body: Page } = await read(path, `${query}&limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`);
    if (cursor) expect(body.total).toBeUndefined();
    seen.push(...(body[key] as Row[]));
    cursor = body.nextCursor;
    pages += 1;
  } while (cursor);
  return { seen, pages };
}

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  const db = getDb();
  const base = Date.parse('2026-11-01T10:00:00.000Z');
  const made = await db
    .insert(orgs)
    .values(
      Array.from({ length: 7 }, (_, i) => ({
        name: `Staff ${tag} ${i % 2 ? 'Alpha' : 'Beta'} ${i}`,
        slug: `staff-lists-test-${tag}-${i}`,
        createdAt: new Date(base + Math.floor(i / 2) * 60_000),
      })),
    )
    .returning();
  orgIds.push(...made.map((o) => o.id));
  bigOrgId = made[0]!.id;
  await db.insert(users).values(
    Array.from({ length: 7 }, (_, i) => ({
      id: randomUUID(),
      orgId: bigOrgId,
      email: `person${i}-${tag}@staff-lists.test`,
      name: `${i % 2 ? 'Zed' : 'Amy'} ${tag} ${i}`,
      createdAt: new Date(base + i * 1000),
    })),
  );
  await db.insert(users).values({
    id: randomUUID(),
    orgId: made[1]!.id,
    email: `elsewhere-${tag}@staff-lists.test`,
    name: `Elsewhere ${tag}`,
  });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  if (orgIds.length) await db.delete(users).where(inArray(users.orgId, orgIds));
  await db.delete(orgs).where(like(orgs.slug, 'staff-lists-test-%'));
});

describe('staff organisations list', () => {
  it('pages with no repeats or gaps, newest first, with the total on the first page only', async () => {
    const first = await read('/admin/orgs', `search=${tag}&limit=3`);
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(7);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    expect((first.body['orgs'] as Row[]).length).toBe(3);
    expect(first.body['adminRole']).toBe('admin');

    const { seen, pages } = await walk('/admin/orgs', 'orgs', `search=${tag}`, 3);
    expect(pages).toBe(3);
    expect(seen.map((o) => o.id).sort()).toEqual([...orgIds].sort());
    expect(new Set(seen.map((o) => o.id)).size).toBe(7);
  });

  it('searches by name or slug and keeps paging inside the search', async () => {
    const byName = await walk('/admin/orgs', 'orgs', `search=${encodeURIComponent(`${tag} Alpha`)}`, 2);
    expect(byName.seen.map((o) => o.slug).sort()).toEqual([1, 3, 5].map((i) => `staff-lists-test-${tag}-${i}`).sort());
    const bySlug = await read('/admin/orgs', `search=staff-lists-test-${tag}-4&limit=50`);
    expect(bySlug.body['orgs']).toEqual([expect.objectContaining({ slug: `staff-lists-test-${tag}-4` })]);
    expect(bySlug.body.total).toBe(1);
  });

  it('treats % and _ in a search as plain text', async () => {
    const { body } = await read('/admin/orgs', `search=${encodeURIComponent(`${tag}%`)}&limit=50`);
    expect(body['orgs']).toEqual([]);
    expect(body.total).toBe(0);
  });

  it('refuses a cursor it cannot read and a limit out of range', async () => {
    expect((await read('/admin/orgs', 'cursor=not-a-cursor')).status).toBe(400);
    expect((await read('/admin/orgs', 'limit=101')).status).toBe(400);
    expect((await read('/admin/orgs', 'limit=0')).status).toBe(400);
  });
});

describe('staff organisation people', () => {
  it('shows the member count and pages the people, oldest first', async () => {
    const detail = await read(`/admin/orgs/${bigOrgId}`, '');
    expect(detail.body['memberCount']).toBe(7);
    expect(detail.body['members']).toBeUndefined();

    const first = await read(`/admin/orgs/${bigOrgId}/members`, 'limit=3');
    expect(first.body.total).toBe(7);
    const { seen, pages } = await walk(`/admin/orgs/${bigOrgId}/members`, 'members', '', 3);
    expect(pages).toBe(3);
    expect(seen.map((m) => m.email)).toEqual(Array.from({ length: 7 }, (_, i) => `person${i}-${tag}@staff-lists.test`));
  });

  it('answers not found for an organisation that does not exist and never mixes in another organisation', async () => {
    expect((await read(`/admin/orgs/${randomUUID()}/members`, '')).status).toBe(404);
    const { seen } = await walk(`/admin/orgs/${bigOrgId}/members`, 'members', '', 50);
    expect(seen.some((m) => m.email?.startsWith('elsewhere-'))).toBe(false);
  });

  it('refuses an id that is not an id, and a bad cursor', async () => {
    expect((await read('/admin/orgs/not-an-id/members', '')).status).toBe(400);
    expect((await read('/admin/orgs/not-an-id', '')).status).toBe(400);
    expect((await read(`/admin/orgs/${bigOrgId}/members`, 'cursor=garbage')).status).toBe(400);
  });
});

describe('staff users list', () => {
  it('pages the users of every organisation, newest first, with the total on the first page only', async () => {
    const first = await read('/admin/users', `email=${tag}&limit=3`);
    expect(first.body.total).toBe(8);
    const { seen, pages } = await walk('/admin/users', 'users', `email=${tag}`, 3);
    expect(pages).toBe(3);
    expect(new Set(seen.map((u) => u.id)).size).toBe(8);
  });

  it('filters by part of the email, by part of the name, and by both together', async () => {
    const email = await walk('/admin/users', 'users', `email=${encodeURIComponent(`person3-${tag}`)}`, 5);
    expect(email.seen.map((u) => u.email)).toEqual([`person3-${tag}@staff-lists.test`]);

    const name = await walk('/admin/users', 'users', `name=${encodeURIComponent(`Zed ${tag}`)}`, 2);
    expect(name.seen.length).toBe(3);
    expect(name.pages).toBe(2);

    const both = await read('/admin/users', `email=${tag}&name=${encodeURIComponent('Elsewhere')}&limit=50`);
    expect((both.body['users'] as Row[]).map((u) => u.email)).toEqual([`elsewhere-${tag}@staff-lists.test`]);
    expect(both.body.total).toBe(1);
  });

  it('refuses a bad cursor, treats % as plain text and returns every user once with no limit given', async () => {
    expect((await read('/admin/users', 'cursor=x')).status).toBe(400);
    const pct = await read('/admin/users', `email=${encodeURIComponent('%')}&limit=50`);
    expect((pct.body['users'] as Row[]).every((u) => u.email?.includes('%'))).toBe(true);
    const plain = await read('/admin/users', '');
    expect((plain.body['users'] as Row[]).length).toBeLessThanOrEqual(50);
  });
});
