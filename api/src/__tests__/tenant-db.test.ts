/**
 * The request-scoped transaction (ADR 0025). Requires a live DATABASE_URL where migration 0095 has run.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs, partners } from '../db/index.js';
import { RequestFailed, requestScopedDb, runAsOrg } from '../lib/tenant-db.js';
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

beforeAll(async () => {
  a = await signUpTestOrg('tdb-a');
  b = await signUpTestOrg('tdb-b');
  aPartner = await createTestPartner(a);
  bPartner = await createTestPartner(b);
}, 60_000);

afterAll(async () => {
  for (const org of [a, b]) if (org?.orgId) await removeTestOrg(org);
});

afterEach(() => vi.unstubAllEnvs());

describe('runAsOrg', () => {
  it('reuses the open transaction when called again for the same organisation', async () => {
    const same = await runAsOrg(getDb(), a.orgId, async () => {
      const outer = requestScopedDb();
      return runAsOrg(getDb(), a.orgId, async () => requestScopedDb() === outer);
    });
    expect(same).toBe(true);
  });

  it('makes getDb() see only the organisation, even for a query with no condition', async () => {
    const seen = await runAsOrg(getDb(), a.orgId, async () => getDb().select({ id: partners.id }).from(partners));
    const ids = seen.map((r) => r.id);
    expect(ids).toContain(aPartner);
    expect(ids).not.toContain(bPartner);
  });

  it('gives getDb() back to the owner connection when the request is over', async () => {
    let inside = false;
    await runAsOrg(getDb(), a.orgId, async () => {
      inside = requestScopedDb() !== undefined;
    });
    expect(inside).toBe(true);
    expect(requestScopedDb()).toBeUndefined();
    const ids = (await getDb().select({ id: partners.id }).from(partners)).map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining([aPartner, bPartner]));
  });

  it('keeps work that outlives the request working, on the owner connection', async () => {
    let later: Promise<unknown> = Promise.resolve();
    await runAsOrg(getDb(), a.orgId, async () => {
      later = new Promise((resolve) => setTimeout(resolve, 20)).then(() => getDb().select().from(partners).limit(1));
    });
    await expect(later).resolves.toBeDefined();
  });

  it('leaves no role or organisation behind on the connection', async () => {
    await runAsOrg(getDb(), a.orgId, async () => undefined);
    for (let i = 0; i < 6; i++) {
      const [row] = await getDb().execute<{ r: string; o: string | null }>(
        sql`select current_user as r, nullif(current_setting('app.org_id', true), '') as o`,
      );
      expect(row?.o).toBeNull();
      expect(row?.r).not.toBe('channelops_app');
    }
  });
});

describe('runAsOrg when the request fails', () => {
  it('rolls back what the request wrote', async () => {
    const name = `rolled-back-${Date.now()}`;
    await expect(
      runAsOrg(getDb(), a.orgId, async () => {
        await getDb().insert(partners).values({ orgId: a.orgId, spaceId: a.spaceId, name });
        throw new RequestFailed();
      }),
    ).rejects.toBeInstanceOf(RequestFailed);
    const rows = await getDb().select({ id: partners.id }).from(partners).where(eq(partners.name, name));
    expect(rows).toHaveLength(0);
  });
});

describe('lookups across organisations with TENANT_RLS=on', () => {
  it('still see the other organisations when asking whether an email domain is in use', async () => {
    vi.stubEnv('TENANT_RLS', 'on');
    const res = await a.call('GET', '/api/onboarding/check-domain?email=someone@example.com');
    expect(((await res.json()) as { conflict: boolean }).conflict).toBe(true);
  });

  it('still see the other organisations when a custom domain is claimed', async () => {
    vi.stubEnv('TENANT_RLS', 'on');
    const domain = `claimed-${Date.now()}.example.com`;
    await getDb().update(orgs).set({ customDomain: domain, customDomainVerified: true }).where(eq(orgs.id, a.orgId));
    await getDb().update(orgs).set({ plan: 'enterprise' }).where(eq(orgs.id, b.orgId));
    const res = await b.call('PATCH', '/api/branding', { customDomain: domain });
    expect(res.status).toBe(409);
    await getDb().update(orgs).set({ customDomain: null, customDomainVerified: false }).where(eq(orgs.id, a.orgId));
  });
});

describe('a customer route with TENANT_RLS=on', () => {
  it('works as before', async () => {
    vi.stubEnv('TENANT_RLS', 'on');
    const res = await a.call('POST', '/api/labels', { name: 'scoped' });
    expect(res.status).toBe(201);
    const list = (await (await a.call('GET', '/api/labels')).json()) as
      { labels?: { name: string }[] } | { name: string }[];
    expect(JSON.stringify(list)).toContain('scoped');
    expect(JSON.stringify(await (await b.call('GET', '/api/labels')).json())).not.toContain('scoped');
  });
});
