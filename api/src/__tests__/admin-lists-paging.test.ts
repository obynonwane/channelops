/**
 * Approvals, bot requests and an organisation's override history are read one page at a time, newest first.
 * Requires a live DATABASE_URL. Every row it creates belongs to an organisation whose slug starts with `admin-lists-paging-`.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminApprovalQueue, managedBotRequests, orgOverrideHistory, orgs } from '../db/index.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const suffix = Date.now();
const REASON = `paging-${suffix}`;
let orgId = '';

type Page = { nextCursor: string | null; total?: number } & Record<string, unknown>;

const get = async (path: string, key: string | null = SUPER) => {
  const res = await app.fetch(
    new Request(`http://localhost${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }),
  );
  return { status: res.status, body: (await res.json()) as Page };
};
const rows = <T>(body: Page, key: string) => body[key] as unknown as T[];
const ids = (body: Page, key: string) => rows<{ id: string }>(body, key).map((r) => r.id);

async function everyPage(path: string, key: string, limit: number) {
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const { body } = await get(
      `${path}${path.includes('?') ? '&' : '?'}limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`,
    );
    seen.push(...ids(body, key));
    cursor = body.nextCursor;
  } while (cursor);
  return seen;
}

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  const db = getDb();
  const [org] = await db
    .insert(orgs)
    .values({ name: `Lists ${suffix}`, slug: `admin-lists-paging-${suffix}` })
    .returning({ id: orgs.id });
  orgId = org!.id;
  const start = Date.now() - 600_000;
  const at = (i: number) => new Date(start + i * 1000);
  await db.insert(adminApprovalQueue).values(
    [0, 1, 2, 3, 4].map((i) => ({
      requestedBy: `ops@admin-lists-paging.test`,
      actionType: 'org_delete',
      actionPayload: {},
      reason: REASON,
      orgId,
      status: i % 2 === 0 ? 'pending' : 'approved',
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: at(i),
    })),
  );
  await db.insert(managedBotRequests).values(
    [0, 1, 2, 3, 4].map((i) => ({
      orgId,
      botDisplayName: `Bot ${i}`,
      botUsername: `bot_${suffix}_${i}`,
      status: i < 3 ? 'pending' : 'fulfilled',
      requestedAt: at(i),
    })),
  );
  await db.insert(orgOverrideHistory).values(
    [0, 1, 2, 3, 4].map((i) => ({
      orgId,
      field: 'channels',
      oldValue: String(i),
      newValue: String(i + 1),
      reason: REASON,
      actorEmail: 'ops@admin-lists-paging.test',
      createdAt: at(i),
    })),
  );
});

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  await db.delete(adminApprovalQueue).where(eq(adminApprovalQueue.reason, REASON));
  await db.delete(managedBotRequests).where(eq(managedBotRequests.orgId, orgId));
  await db.delete(orgOverrideHistory).where(eq(orgOverrideHistory.orgId, orgId));
  await db.delete(orgs).where(like(orgs.slug, `admin-lists-paging-${suffix}`));
});

describe('approvals', () => {
  it('pages through every entry of a status, newest first', async () => {
    const first = await get('/admin/approval-queue?status=pending&limit=2');
    expect(first.body.total).toBeGreaterThanOrEqual(3);
    expect(first.body.nextCursor).not.toBeNull();
    const all = await everyPage('/admin/approval-queue?status=pending', 'entries', 2);
    expect(new Set(all).size).toBe(all.length);
    const mine = rows<{ reason: string }>(
      (await get('/admin/approval-queue?status=pending&limit=100')).body,
      'entries',
    );
    expect(mine.filter((e) => e.reason === REASON)).toHaveLength(3);
  });

  it('stays super admin only and refuses a bad cursor', async () => {
    expect((await get('/admin/approval-queue', SUPPORT)).status).toBe(403);
    expect((await get('/admin/approval-queue?cursor=nope')).status).toBe(400);
  });
});

describe('bot and app requests', () => {
  it('pages through the requests of a status and of all', async () => {
    const pending = (await get('/admin/managed-requests?status=pending&limit=100')).body.requests as {
      orgId: string;
    }[];
    expect(pending.filter((r) => r.orgId === orgId)).toHaveLength(3);
    const all = await everyPage('/admin/managed-requests?status=all', 'requests', 2);
    expect(new Set(all).size).toBe(all.length);
    const first = await get('/admin/managed-requests?status=all&limit=2');
    expect(first.body.total).toBeGreaterThanOrEqual(5);
    expect(first.body.nextCursor).not.toBeNull();
  });
});

describe('override history', () => {
  it('pages through one organisation, newest first, with the total on the first page only', async () => {
    const first = await get(`/admin/orgs/${orgId}/overrides?limit=2`);
    expect(first.body.total).toBe(5);
    expect(ids(first.body, 'history')).toHaveLength(2);
    const second = await get(`/admin/orgs/${orgId}/overrides?limit=2&cursor=${first.body.nextCursor}`);
    expect(second.body.total).toBeUndefined();
    const all = await everyPage(`/admin/orgs/${orgId}/overrides`, 'history', 2);
    expect(all).toHaveLength(5);
    expect(new Set(all).size).toBe(5);
    const history = rows<{ oldValue: string }>((await get(`/admin/orgs/${orgId}/overrides`)).body, 'history');
    expect(history.map((r) => r.oldValue)).toEqual(['4', '3', '2', '1', '0']);
  });
});
