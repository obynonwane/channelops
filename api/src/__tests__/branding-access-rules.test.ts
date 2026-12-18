import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const ctx = { orgRole: null as string | null };
const orgFindFirst = vi.fn();
const update = vi.fn();

const fakeDb = () => ({ query: { orgs: { findFirst: orgFindFirst } }, update });
vi.mock('../database.js', () => ({ getDb: fakeDb, getOwnerDb: fakeDb }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string | null) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', ctx.orgRole);
    await next();
  },
}));
vi.mock('../services/plan-access.js', () => ({ requireEnterprise: vi.fn() }));
vi.mock('node:dns/promises', () => ({ resolveTxt: vi.fn().mockResolvedValue([]) }));

const { brandingRoute } = await import('../routes/branding.js');
const app = new Hono().route('/api/branding', brandingRoute);
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api/branding${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

const member = { name: 'a member', role: null };
const admin = { name: 'an org admin', role: 'org_admin' };
const owner = { name: 'the org owner', role: 'org_owner' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'key');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'rd', name: 'x.com', status: 'pending', records: [] }),
      text: async () => '',
    }),
  );
  orgFindFirst.mockResolvedValue({ emailDomainResendId: 'rd', customDomain: 'portal.acme.com', emailDomain: 'x.com' });
  update.mockImplementation(() => chain([{ displayName: 'x' }]).builder);
});
afterEach(() => vi.unstubAllGlobals());

const adminCalls: [string, string, string, unknown?][] = [
  ['change the name, logo or sender name', 'PATCH', '', { displayName: 'New name' }],
  ['register an email sending domain', 'POST', '/email-domain', { domain: 'acme.com' }],
  ['read the email domain DNS status', 'GET', '/email-domain/dns'],
  ['verify the email sending domain', 'POST', '/email-domain/verify'],
  ['remove the email sending domain', 'DELETE', '/email-domain'],
  ['see the custom domain setup', 'GET', '/custom-domain'],
];
const ownerCalls: [string, string, string, unknown?][] = [
  ['set the custom domain', 'PATCH', '', { customDomain: 'portal.acme.com' }],
  ['verify the custom domain', 'POST', '/custom-domain/verify'],
  ['remove the custom domain', 'DELETE', '/custom-domain'],
];

describe('branding: who may change what', () => {
  for (const [what, method, path, body] of adminCalls) {
    it(`a member may NOT ${what}`, async () => {
      ctx.orgRole = member.role;
      expect((await send(method, path, body)).status).toBe(403);
      expect(update).not.toHaveBeenCalled();
    });
    for (const actor of [admin, owner]) {
      it(`${actor.name} may ${what}`, async () => {
        ctx.orgRole = actor.role;
        expect((await send(method, path, body)).status).not.toBe(403);
      });
    }
  }

  for (const [what, method, path, body] of ownerCalls) {
    for (const actor of [member, admin]) {
      it(`${actor.name} may NOT ${what}`, async () => {
        ctx.orgRole = actor.role;
        expect((await send(method, path, body)).status).toBe(403);
        expect(update).not.toHaveBeenCalled();
      });
    }
    it(`the org owner may ${what}`, async () => {
      ctx.orgRole = owner.role;
      expect((await send(method, path, body)).status).not.toBe(403);
    });
  }

  it('lets any member read the branding (name and logo) to display it', async () => {
    ctx.orgRole = member.role;
    orgFindFirst.mockResolvedValueOnce({ displayName: 'Acme', logoUrl: null, plan: 'pro' });
    expect((await send('GET', '')).status).toBe(200);
  });
});

describe('custom domain: one organisation per domain', () => {
  it('refuses a domain another organisation already uses, whatever the letter case', async () => {
    ctx.orgRole = owner.role;
    orgFindFirst.mockResolvedValueOnce({ id: 'org-other', customDomainVerified: true });
    expect((await send('PATCH', '', { customDomain: 'Portal.Acme.com' })).status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });

  it('does not let an unverified claim block the real owner of the domain', async () => {
    ctx.orgRole = owner.role;
    orgFindFirst.mockResolvedValueOnce({ id: 'org-other', customDomainVerified: false });
    expect((await send('PATCH', '', { customDomain: 'portal.acme.com' })).status).toBe(200);
  });

  it('treats a changed domain as not yet verified', async () => {
    ctx.orgRole = owner.role;
    orgFindFirst.mockResolvedValueOnce(undefined);
    const saved = chain([{ customDomain: 'new.acme.com' }]);
    update.mockReset();
    update.mockReturnValueOnce(saved.builder);
    expect((await send('PATCH', '', { customDomain: 'new.acme.com' })).status).toBe(200);
    expect(saved.calls.find(([m]) => m === 'set')?.[1][0]).toEqual({
      customDomain: 'new.acme.com',
      customDomainVerified: false,
      customDomainVerifiedAt: null,
    });
  });

  it("accepts a free domain, or the organisation's own", async () => {
    ctx.orgRole = owner.role;
    orgFindFirst.mockResolvedValueOnce(undefined);
    expect((await send('PATCH', '', { customDomain: 'portal.acme.com' })).status).toBe(200);
    orgFindFirst.mockResolvedValueOnce({ id: 'org-1' });
    expect((await send('PATCH', '', { customDomain: 'portal.acme.com' })).status).toBe(200);
  });
});
