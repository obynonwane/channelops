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
// Routes that authenticate with a secret, a staff login or a SCIM token answer 401 to a customer session.
const TOKEN_AUTH = /\/webhook|^\/(scim|admin)\/|^\/api\/blog\//;
const ID_PARAM = /^(id|[a-zA-Z]+Id)$/;

let a: TestOrg;
let b: TestOrg;
let tenantTables: string[] = [];
let aIds: string[] = [];
let bIds: string[] = [];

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

async function harvestIds(org: TestOrg): Promise<string[]> {
  const ids = new Set<string>([org.orgId, org.userId, org.spaceId]);
  const db = getDb();
  for (const table of tenantTables) {
    const rows = await db
      .execute<{ id: string | null }>(
        sql`select id::text as id from ${sql.identifier(table)} where org_id = ${org.orgId}`,
      )
      .catch(() => []);
    for (const r of rows) if (r.id) ids.add(r.id);
  }
  return [...ids];
}

async function seedA(): Promise<void> {
  const db = getDb();
  const created = async (path: string, body: unknown): Promise<void> => {
    const res = await a.call('POST', path, body);
    if (!res.ok) throw new Error(`seeding ${path} failed: ${res.status}`);
  };
  await created('/api/partners', { spaceId: a.spaceId, name: `${MARKER} partner` });
  await created('/api/announcements', {
    spaceId: a.spaceId,
    title: `${MARKER} title`,
    source: `${MARKER} body`,
  });
  await created('/api/campaigns', { spaceId: a.spaceId, name: `${MARKER} campaign` });
  await created('/api/labels', { name: `${MARKER} label` });
  await created('/api/announcement-templates', { name: `${MARKER} template`, source: `${MARKER} body` });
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

function fill(template: string, values: string[]): string {
  let i = 0;
  return template.replace(/:\w+(\{[^}]*\})?/g, () => values[Math.min(i++, values.length - 1)]!);
}

function idParams(route: { method: string; path: string }): string[] | null {
  if (!METHODS.has(route.method) || SKIPPED_PREFIXES.some((p) => route.path.startsWith(p))) return null;
  const params = route.path.match(/:\w+/g)?.map((p) => p.slice(1)) ?? [];
  return params.length > 0 && params.every((p) => ID_PARAM.test(p)) ? params : null;
}

function pathsFor(path: string, params: string[]): string[] {
  const paths = aIds.map((id) => fill(path, [id]));
  if (params.length === 1) return paths;
  const paired = aIds.flatMap((id) =>
    bIds.slice(0, 6).map((own) => fill(path, [...params.slice(1).map(() => own), id])),
  );
  return [...paths, ...paired];
}

function probes(): { method: string; path: string }[] {
  const out = new Map<string, { method: string; path: string }>();
  for (const route of app.routes) {
    const params = idParams(route);
    if (!params) continue;
    for (const path of pathsFor(route.path, params)) out.set(`${route.method} ${path}`, { method: route.method, path });
  }
  return [...out.values()];
}

async function inBatches<T, R>(items: T[], size: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map((item, j) => work(item, i + j)))));
  }
  return out;
}

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in tests')));
  a = await signUpTestOrg('iso-a');
  b = await signUpTestOrg('iso-b');
  tenantTables = await tablesWithOrgColumn();
  await seedA();
  aIds = await harvestIds(a);
  bIds = await harvestIds(b);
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
  for (const org of [a, b]) {
    if (!org?.orgId) continue;
    await clearTenantRows(org);
    await removeTestOrg(org);
  }
});

describe('company B calling routes with company A ids', () => {
  it('sees nothing of A and changes nothing of A', async () => {
    expect(aIds.length).toBeGreaterThan(8);
    const own = await b.call('GET', '/api/labels');
    expect(own.status).toBe(200);
    const before = await snapshot();
    const all = probes();
    expect(all.length).toBeGreaterThan(200);

    const answers = await inBatches(all, 8, async ({ method, path }, n) => {
      const payload = method === 'GET' || method === 'DELETE' ? undefined : {};
      const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
      const answer = await Promise.race([
        (async () => {
          const res = await b.call(method, path, payload, { 'x-forwarded-for': ip });
          return { status: res.status, body: await res.text() };
        })(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      return { method, path, answer };
    });

    const timedOut = answers.filter((x) => x.answer === null);
    const answered = answers.flatMap((x) => (x.answer ? [{ ...x, ...x.answer }] : []));
    expect(timedOut.length).toBeLessThan(Math.max(5, all.length * 0.01));
    expect(
      answered
        .filter((x) => (x.status === 401 && !TOKEN_AUTH.test(x.path)) || x.status === 429)
        .map((x) => `${x.method} ${x.path} ${x.status}`),
    ).toEqual([]);

    const leaks = answered
      .filter(
        (x) => x.body.includes(MARKER) || (x.status < 400 && aIds.some((id) => id !== a.orgId && x.body.includes(id))),
      )
      .map((x) => `${x.method} ${x.path} -> ${x.status}`);
    expect(leaks).toEqual([]);
    expect(await snapshot()).toEqual(before);
  }, 600_000);
});
