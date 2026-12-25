import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation(function MockQueue() {
    return { add: vi.fn().mockResolvedValue({ id: 'job' }), close: vi.fn() };
  }),
  Worker: vi.fn().mockImplementation(function MockWorker() {
    return { close: vi.fn() };
  }),
  QueueEvents: vi.fn().mockImplementation(function MockQueueEvents() {
    return { close: vi.fn() };
  }),
}));

import { getDb } from '../database.js';
import { orgEmailDomains, spaces, spaceMembers } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

let owner: TestOrg;
let adminA: TestMember;
let operatorA: TestMember;
let spaceB: string;
let verifiedId = '';
let pendingId = '';

beforeAll(async () => {
  owner = await signUpTestOrg('dom-role');
  const db = getDb();
  const [b] = await db
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await db
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  adminA = await addTestMember(owner, 'dom-role-ad', 'space_admin');
  operatorA = await addTestMember(owner, 'dom-role-op', 'space_operator');
  const [v] = await db
    .insert(orgEmailDomains)
    .values({
      orgId: owner.orgId,
      domain: 'verified.example.com',
      resendDomainId: 'resend-secret-id',
      status: 'verified',
      dnsRecords: [{ type: 'TXT', value: 'secret-record' }],
      isPrimary: true,
    })
    .returning({ id: orgEmailDomains.id });
  verifiedId = v?.id ?? '';
  const [p] = await db
    .insert(orgEmailDomains)
    .values({ orgId: owner.orgId, domain: 'pending.example.com', status: 'pending' })
    .returning({ id: orgEmailDomains.id });
  pendingId = p?.id ?? '';
}, 120_000);

afterAll(async () => {
  await getDb().delete(orgEmailDomains).where(eq(orgEmailDomains.orgId, owner.orgId));
  await adminA.remove();
  await operatorA.remove();
  await removeTestOrg(owner);
}, 60_000);

type Listed = { domains: Array<Record<string, unknown>> };

describe('email domains: who sees and changes them', () => {
  it('shows an Org Owner everything', async () => {
    const body = (await (await owner.call('GET', '/api/email-domains')).json()) as Listed;
    const verified = body.domains.find((d) => d['id'] === verifiedId);
    expect(verified).toMatchObject({ resendDomainId: 'resend-secret-id' });
    expect(verified?.['dnsRecords']).toBeTruthy();
  });

  it('shows a Space Admin only names, status and from fields, with no provider ids or DNS records', async () => {
    const res = await adminA.call('GET', '/api/email-domains');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Listed;
    const verified = body.domains.find((d) => d['id'] === verifiedId);
    expect(verified).toEqual({
      id: verifiedId,
      domain: 'verified.example.com',
      status: 'verified',
      isPrimary: true,
      fromName: '',
      fromAddress: '',
    });
  });

  it('shows any member the same names-only list, so the composer can show the sender', async () => {
    const body = (await (await operatorA.call('GET', '/api/email-domains')).json()) as Listed;
    expect(body.domains.map((d) => d['domain']).sort()).toEqual(['pending.example.com', 'verified.example.com']);
    expect(body.domains.every((d) => !('resendDomainId' in d) && !('dnsRecords' in d))).toBe(true);
  });

  it('lets only an Org Owner or Org Admin add, verify, change or remove a domain', async () => {
    for (const [method, path, body] of [
      ['POST', '/api/email-domains', { domain: 'new.example.com' }],
      ['GET', `/api/email-domains/${verifiedId}/dns`, undefined],
      ['POST', `/api/email-domains/${verifiedId}/verify`, undefined],
      ['PATCH', `/api/email-domains/${verifiedId}`, { fromName: 'X' }],
      ['DELETE', `/api/email-domains/${pendingId}`, undefined],
    ] as const) {
      expect((await adminA.call(method, path, body)).status, `${method} ${path}`).toBe(403);
    }
  });
});

describe('a Space chooses its sender domain', () => {
  it('lets a Space Admin choose a verified domain for their own Space', async () => {
    const res = await adminA.call('PATCH', `/api/spaces/${owner.spaceId}/email-sender`, {
      emailDomainId: verifiedId,
      emailFromAddress: 'sales',
    });
    expect(res.status).toBe(200);
  });

  it('refuses a domain that is not verified yet', async () => {
    const res = await adminA.call('PATCH', `/api/spaces/${owner.spaceId}/email-sender`, { emailDomainId: pendingId });
    expect(res.status).toBe(400);
  });

  it('refuses a Space Admin changing another Space’s sender', async () => {
    const res = await adminA.call('PATCH', `/api/spaces/${spaceB}/email-sender`, { emailDomainId: verifiedId });
    expect(res.status).toBe(403);
  });

  it('keeps a Space on its current domain when it later stops being verified, so the from name can still change', async () => {
    await getDb().update(orgEmailDomains).set({ status: 'failed' }).where(eq(orgEmailDomains.id, verifiedId));
    const res = await adminA.call('PATCH', `/api/spaces/${owner.spaceId}/email-sender`, {
      emailDomainId: verifiedId,
      emailFromName: 'Sales team',
    });
    expect(res.status).toBe(200);
    await getDb().update(orgEmailDomains).set({ status: 'verified' }).where(eq(orgEmailDomains.id, verifiedId));
  });

  it('refuses a from address that is not a plain local part', async () => {
    for (const bad of ['x@evil', 'a b', 'ceo\n']) {
      const res = await adminA.call('PATCH', `/api/spaces/${owner.spaceId}/email-sender`, { emailFromAddress: bad });
      expect(res.status, bad).toBe(400);
    }
  });

  it('shows an Org Owner’s writes still work: an Org Owner may remove a domain', async () => {
    expect((await owner.call('DELETE', `/api/email-domains/${pendingId}`)).status).toBe(200);
  });
});
