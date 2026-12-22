import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs } from '../db/index.js';
import { markOrgPaid } from '../repositories/billing-records.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let rival: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('seats-only');
  rival = await signUpTestOrg('seats-only-rival');
  await db.update(orgs).set({ plan: 'seat' }).where(eq(orgs.id, org.orgId));
  await db.update(orgs).set({ plan: 'seat' }).where(eq(orgs.id, rival.orgId));
});

afterAll(async () => {
  await removeTestOrg(org);
  await removeTestOrg(rival);
});

const plan = async (orgId: string) => (await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) }))?.plan;

describe('seats are the only plan (ADR 0029)', () => {
  it('lets an organisation on the seat plan set a custom domain', async () => {
    const res = await org.call('PATCH', '/api/branding', { customDomain: 'portal.seats-only.test' });
    expect(res.status).toBe(200);
  });

  it('still refuses a domain another organisation has proved it owns', async () => {
    await db.update(orgs).set({ customDomainVerified: true }).where(eq(orgs.id, org.orgId));
    const res = await rival.call('PATCH', '/api/branding', { customDomain: 'portal.seats-only.test' });
    expect(res.status).toBe(409);
  });

  it('puts an organisation left on a removed plan onto the seat plan when it pays', async () => {
    await db.update(orgs).set({ plan: 'enterprise' }).where(eq(orgs.id, org.orgId));
    await db.transaction((tx) => markOrgPaid(tx, org.orgId, new Date(Date.now() + 86_400_000)));
    expect(await plan(org.orgId)).toBe('seat');
  });
});
