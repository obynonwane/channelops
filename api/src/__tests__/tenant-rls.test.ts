/**
 * The database refuses another organisation's rows on its own (ADR 0025): as the channelops_app role with
 * app.org_id set, a query with no organisation condition still only sees that organisation.
 * Requires a live DATABASE_URL on a database where migration 0095 has run.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { createTestPartner, removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let a: TestOrg;
let b: TestOrg;
let aPartner = '';
let bPartner = '';
let orgTables: string[] = [];

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

async function asApp<T>(orgId: string | null, work: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`set local role channelops_app`);
    if (orgId) await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    return work(tx);
  });
}

async function rows<T extends Record<string, unknown>>(tx: Tx, query: ReturnType<typeof sql>): Promise<T[]> {
  return [...(await tx.execute(query))] as unknown as T[];
}

beforeAll(async () => {
  a = await signUpTestOrg('rls-a');
  b = await signUpTestOrg('rls-b');
  aPartner = await createTestPartner(a);
  bPartner = await createTestPartner(b);
  const found = await getDb().execute<{ table_name: string }>(
    sql`select c.table_name from information_schema.columns c
        join pg_class k on k.relname = c.table_name and k.relnamespace = 'public'::regnamespace and k.relkind = 'r'
        where c.table_schema = 'public' and c.column_name = 'org_id' and c.table_name not like 'admin\_%'
        order by 1`,
  );
  orgTables = [...found].map((r) => r.table_name);
}, 60_000);

afterAll(async () => {
  for (const org of [a, b]) if (org?.orgId) await removeTestOrg(org);
});

describe('policies cover every table with an org_id column', () => {
  it('has row-level security enabled and a policy on each', async () => {
    const covered = await getDb().execute<{ relname: string }>(
      sql`select k.relname from pg_class k
          where k.relnamespace = 'public'::regnamespace and k.relrowsecurity
            and exists (select 1 from pg_policies p where p.tablename = k.relname)`,
    );
    const have = new Set([...covered].map((r) => r.relname));
    expect(orgTables.filter((t) => !have.has(t))).toEqual([]);
  });
});

describe('as the application role', () => {
  it('sees only its own partners without any organisation condition', async () => {
    const seen = await asApp(a.orgId, (tx) => rows<{ id: string }>(tx, sql`select id from partners`));
    expect(seen.map((r) => r.id)).toContain(aPartner);
    expect(seen.map((r) => r.id)).not.toContain(bPartner);
  });

  it('sees nothing in any organisation table when no organisation is set', async () => {
    const leaks: string[] = [];
    await asApp(null, async (tx) => {
      for (const table of orgTables) {
        const [r] = await rows<{ n: string }>(tx, sql`select count(*)::text as n from ${sql.identifier(table)}`);
        if (r && r.n !== '0') leaks.push(`${table}: ${r.n}`);
      }
    });
    expect(leaks).toEqual([]);
  });

  it("sees no other organisation's rows in any organisation table", async () => {
    const leaks: string[] = [];
    await asApp(a.orgId, async (tx) => {
      for (const table of orgTables) {
        const [r] = await rows<{ n: string }>(
          tx,
          sql`select count(*)::text as n from ${sql.identifier(table)} where org_id is distinct from ${a.orgId}`,
        );
        if (r && r.n !== '0') leaks.push(`${table}: ${r.n}`);
      }
    });
    expect(leaks).toEqual([]);
  });

  it("cannot change or remove another organisation's row", async () => {
    await asApp(a.orgId, async (tx) => {
      const updated = await rows(tx, sql`update partners set name = 'taken' where id = ${bPartner} returning id`);
      const deleted = await rows(tx, sql`delete from partners where id = ${bPartner} returning id`);
      expect(updated).toEqual([]);
      expect(deleted).toEqual([]);
    });
    const [still] = await rows<{ name: string }>(
      { execute: (q: never) => getDb().execute(q) } as unknown as Tx,
      sql`select name from partners where id = ${bPartner}`,
    );
    expect(still?.name).toBe('Partner');
  });

  it('cannot create a row for another organisation', async () => {
    await expect(
      asApp(a.orgId, (tx) =>
        tx.execute(sql`insert into partners (org_id, space_id, name) values (${b.orgId}, ${b.spaceId}, 'planted')`),
      ),
    ).rejects.toThrow();
  });

  it('cannot reach the staff tables', async () => {
    await expect(asApp(a.orgId, (tx) => tx.execute(sql`select * from admin_users`))).rejects.toThrow();
  });

  it('cannot turn the old bypass setting into access', async () => {
    const seen = await asApp(a.orgId, async (tx) => {
      await tx.execute(sql`select set_config('app.admin_bypass', 'true', true)`);
      return rows<{ id: string }>(tx, sql`select id from partners`);
    });
    expect(seen.map((r) => r.id)).not.toContain(bPartner);
  });
});

describe('the owner connection', () => {
  it('still sees every organisation, as the worker and the admin routes need', async () => {
    const seen = await getDb().execute<{ id: string }>(sql`select id from partners`);
    const ids = [...seen].map((r) => r.id);
    expect(ids).toContain(aPartner);
    expect(ids).toContain(bPartner);
  });
});
