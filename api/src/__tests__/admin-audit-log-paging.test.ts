/**
 * The admin audit log is read one page at a time, newest first, and its filters search the whole log.
 * Requires a live DATABASE_URL. Every row it creates uses an email that ends in `@audit-paging.test`.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminAuditLog } from '../db/index.js';
import { like } from 'drizzle-orm';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const DOMAIN = '@audit-paging.test';
const SUPPORT = adminSessionToken('admin');
const suffix = Date.now();
const TARGET = `paging-${suffix}`;
const ALICE = `alice-${suffix}${DOMAIN}`;
const BOB = `bob-${suffix}${DOMAIN}`;

type Entry = { id: string; action: string; actorEmail: string | null };
type Page = { entries: Entry[]; nextCursor: string | null; total?: number };

const get = (path: string, key: string | null = SUPPORT) =>
  app.fetch(new Request(`http://localhost${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }));
const page = async (query: string) =>
  (await get(`/admin/audit-log?targetId=${TARGET}&${query}`)).json() as Promise<Page>;

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  const rows = [
    ['audit_test.alpha', ALICE],
    ['audit_test.alpha', BOB],
    ['audit_test.beta', ALICE],
    ['audit_test.alpha', ALICE],
    ['audit_test.beta', BOB],
  ] as const;
  const start = Date.now() - 60_000;
  await getDb()
    .insert(adminAuditLog)
    .values(
      rows.map(([action, actorEmail], i) => ({
        actorRole: 'admin',
        action,
        actorEmail,
        targetType: 'test',
        targetId: TARGET,
        createdAt: new Date(start + i * 1000),
      })),
    );
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await getDb()
    .delete(adminAuditLog)
    .where(like(adminAuditLog.actorEmail, `%${DOMAIN}`));
});

describe('audit log paging', () => {
  it('reads the whole log in pages, newest first, with the total on the first page only', async () => {
    const first = await page('limit=2');
    expect(first.entries).toHaveLength(2);
    expect(first.total).toBe(5);
    expect(first.nextCursor).not.toBeNull();
    const second = await page(`limit=2&cursor=${first.nextCursor}`);
    expect(second.entries).toHaveLength(2);
    expect(second.total).toBeUndefined();
    const third = await page(`limit=2&cursor=${second.nextCursor}`);
    expect(third.entries).toHaveLength(1);
    expect(third.nextCursor).toBeNull();
    const seen = [...first.entries, ...second.entries, ...third.entries];
    expect(new Set(seen.map((e) => e.id)).size).toBe(5);
    expect(seen.map((e) => e.action)).toEqual([
      'audit_test.beta',
      'audit_test.alpha',
      'audit_test.beta',
      'audit_test.alpha',
      'audit_test.alpha',
    ]);
  });

  it('filters by action prefix and by person across every page', async () => {
    const alpha = await page('limit=1&action=audit_test.al');
    expect(alpha.total).toBe(3);
    const everyone: Entry[] = [...alpha.entries];
    let next = alpha.nextCursor;
    while (next) {
      const more = await page(`limit=1&action=audit_test.al&cursor=${next}`);
      everyone.push(...more.entries);
      next = more.nextCursor;
    }
    expect(everyone.map((e) => e.action)).toEqual(['audit_test.alpha', 'audit_test.alpha', 'audit_test.alpha']);
    const bob = await page(`actor=${encodeURIComponent(BOB)}`);
    expect(bob.entries.map((e) => e.actorEmail)).toEqual([BOB, BOB]);
    expect(bob.total).toBe(2);
  });

  it('matches the whole action name when asked to, and the start of it otherwise', async () => {
    expect((await page('action=audit_test.alp&exact=true')).entries).toHaveLength(0);
    expect((await page('action=audit_test.alpha&exact=true')).entries).toHaveLength(3);
    expect((await page('action=audit_test.alp')).entries).toHaveLength(3);
  });

  it('treats % and _ in the action filter as plain characters', async () => {
    expect((await page('action=%25')).entries).toHaveLength(0);
    expect((await page('action=audit_test._lpha')).entries).toHaveLength(0);
  });

  it('refuses a cursor it cannot read and a page size over 100', async () => {
    expect((await get(`/admin/audit-log?cursor=not-a-cursor`)).status).toBe(400);
    expect((await get(`/admin/audit-log?limit=101`)).status).toBe(400);
  });

  it('lists the action names and people for the filters', async () => {
    const res = await get('/admin/audit-log/options');
    expect(res.status).toBe(200);
    const options = (await res.json()) as { actions: string[]; actors: string[] };
    expect(options.actions).toEqual(expect.arrayContaining(['audit_test.alpha', 'audit_test.beta']));
    expect(options.actors).toEqual(expect.arrayContaining([ALICE, BOB]));
  });

  it('needs a staff sign-in', async () => {
    expect((await get('/admin/audit-log', null)).status).toBe(401);
    expect((await get('/admin/audit-log/options', null)).status).toBe(401);
  });
});
