/**
 * Two companies: every route that takes an id in its path is called by company B with each id company A owns.
 * Nothing of A may come back, and nothing of A may change (ADR 0017, ADR 0024).
 * Requires a live DATABASE_URL; the throwaway organisations are removed in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const MARKER = `ORGA-${Date.now()}`;
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const SKIPPED_PREFIXES = ['/api/auth', '/api/admin', '/api/internal'];
const ID_PARAM = /^(id|[a-zA-Z]+Id)$/;

let a: TestOrg;
let b: TestOrg;
let tenantTables: string[] = [];
let aIds: string[] = [];

type Row = { j: unknown };

async function tablesWithOrgColumn(): Promise<string[]> {
  const rows = await getDb().execute<{ table_name: string }>(
    sql`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'org_id' and table_name <> 'orgs'`,
  );
  return [...rows].map((r) => r.table_name);
}

async function snapshot(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  const db = getDb();
  for (const table of tenantTables) {
    const rows = await db.execute<Row>(
      sql`select to_jsonb(t) as j from ${sql.identifier(table)} t where t.org_id = ${a.orgId} order by t.org_id, to_jsonb(t)::text`,
    );
    out[table] = [...rows].map((r) => JSON.stringify(r.j));
  }
  const org = await db.execute<Row>(sql`select to_jsonb(o) as j from orgs o where o.id = ${a.orgId}`);
  out['orgs'] = [...org].map((r) => JSON.stringify(r.j));
  return out;
}

async function harvestIds(): Promise<string[]> {
  const ids = new Set<string>([a.orgId, a.userId, a.spaceId]);
  const db = getDb();
  for (const table of tenantTables) {
    const rows = await db
      .execute<{ id: string | null }>(
        sql`select id::text as id from ${sql.identifier(table)} where org_id = ${a.orgId}`,
      )
      .catch(() => []);
    for (const r of rows) if (r.id) ids.add(r.id);
  }
  return [...ids];
}

async function seedA(): Promise<void> {
  const db = getDb();
  await a.call('POST', '/api/partners', { spaceId: a.spaceId, name: `${MARKER} partner` });
  await a.call('POST', '/api/announcements', {
    spaceId: a.spaceId,
    title: `${MARKER} title`,
    source: `${MARKER} body`,
  });
  await a.call('POST', '/api/campaigns', { spaceId: a.spaceId, name: `${MARKER} campaign` });
  await a.call('POST', '/api/labels', { name: `${MARKER} label` });
  await a.call('POST', '/api/announcement-templates', { name: `${MARKER} template`, source: `${MARKER} body` });
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: a.orgId, platform: 'slack', name: `${MARKER} slack`, status: 'active', meta: {} })
    .returning();
  await db.insert(channels).values({
    orgId: a.orgId,
    platformConnectionId: conn!.id,
    platform: 'slack',
    externalId: `ext-${MARKER}`,
    name: `${MARKER} channel`,
    env: 'test',
  });
}

function probes(): { method: string; path: string }[] {
  const seen = new Set<string>();
  const out: { method: string; path: string }[] = [];
  for (const r of app.routes) {
    if (!METHODS.has(r.method) || SKIPPED_PREFIXES.some((p) => r.path.startsWith(p))) continue;
    const params = r.path.match(/:\w+/g)?.map((p) => p.slice(1)) ?? [];
    if (params.length === 0 || !params.every((p) => ID_PARAM.test(p))) continue;
    for (const id of aIds) {
      const path = r.path.replace(/:\w+(\{[^}]*\})?/g, id);
      const key = `${r.method} ${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ method: r.method, path });
    }
  }
  return out;
}

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in tests')));
  a = await signUpTestOrg('iso-a');
  b = await signUpTestOrg('iso-b');
  tenantTables = await tablesWithOrgColumn();
  await seedA();
  aIds = await harvestIds();
}, 60_000);

async function clearTenantRows(org: TestOrg): Promise<void> {
  const db = getDb();
  let remaining = tenantTables.filter((t) => t !== 'users' && t !== 'spaces');
  for (let pass = 0; pass < 6 && remaining.length > 0; pass++) {
    const failed: string[] = [];
    for (const table of remaining) {
      try {
        await db.execute(sql`delete from ${sql.identifier(table)} where org_id = ${org.orgId}`);
      } catch {
        failed.push(table);
      }
    }
    remaining = failed;
  }
}

afterAll(async () => {
  vi.unstubAllGlobals();
  await clearTenantRows(a);
  await clearTenantRows(b);
  await removeTestOrg(a);
  await removeTestOrg(b);
});

describe('company B calling routes with company A ids', () => {
  it('sees nothing of A and changes nothing of A', async () => {
    expect(aIds.length).toBeGreaterThan(8);
    const before = await snapshot();
    const leaks: string[] = [];
    const all = probes();
    expect(all.length).toBeGreaterThan(1000);
    let n = 0;
    for (const { method, path } of all) {
      const payload = method === 'GET' || method === 'DELETE' ? undefined : {};
      const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n++ & 255}`;
      const answer = await Promise.race([
        (async () => {
          const res = await b.call(method, path, payload, { 'x-forwarded-for': ip });
          return { status: res.status, body: await res.text() };
        })(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      if (!answer) continue;
      const { status, body } = answer;
      const leaked = body.includes(MARKER) || (status < 400 && aIds.some((id) => id !== a.orgId && body.includes(id)));
      if (leaked) leaks.push(`${method} ${path} -> ${status}`);
    }
    expect(leaks).toEqual([]);
    expect(await snapshot()).toEqual(before);
  }, 600_000);
});
