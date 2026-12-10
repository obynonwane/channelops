import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const orgFindFirst = vi.fn();
const update = vi.fn();
const resolveTxt = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: { orgs: { findFirst: orgFindFirst } }, update }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_owner');
    await next();
  },
}));
vi.mock('../services/plan-access.js', () => ({ requireEnterprise: vi.fn() }));
vi.mock('node:dns/promises', () => ({ resolveTxt }));

const { brandingRoute } = await import('../routes/branding.js');
const app = new Hono().route('/api/branding', brandingRoute);
const send = (method: string, path: string) => app.request(`/api/branding${path}`, { method });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'key');
});
afterEach(() => vi.unstubAllGlobals());

describe('email domain verify and delete', () => {
  it('404s when no domain is registered', async () => {
    orgFindFirst.mockResolvedValueOnce({ emailDomainResendId: null });
    expect((await send('POST', '/email-domain/verify')).status).toBe(404);
  });

  it('asks Resend to verify, reads the status, and saves whether it is verified', async () => {
    orgFindFirst.mockResolvedValueOnce({ emailDomain: 'acme.com', emailDomainResendId: 'rd-1' });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'rd-1', name: 'acme.com', status: 'verified', records: [] }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('POST', '/email-domain/verify')).json()).toEqual({
      domain: 'acme.com',
      status: 'verified',
      verified: true,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/domains/rd-1/verify');
    expect(setOf(calls)).toEqual({ emailDomainVerified: true });
  });

  it('removes the domain from Resend and clears it, even if Resend fails', async () => {
    orgFindFirst.mockResolvedValueOnce({ emailDomainResendId: 'rd-1' });
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('network'));
    vi.stubGlobal('fetch', fetchMock);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('DELETE', '/email-domain')).json()).toEqual({ ok: true });
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'DELETE' });
    expect(setOf(calls)).toEqual({ emailDomain: null, emailDomainVerified: false, emailDomainResendId: null });
  });
});

describe('custom domain', () => {
  it('shows the CNAME and ownership TXT records for the configured domain, none when unset', async () => {
    orgFindFirst.mockResolvedValueOnce({ customDomain: 'portal.acme.com', customDomainVerified: false });
    const body = (await (await send('GET', '/custom-domain')).json()) as {
      dnsRecords: { type: string; host: string; value: string }[];
    };
    expect(body.dnsRecords).toMatchObject([
      { type: 'CNAME', host: 'portal.acme.com' },
      { type: 'TXT', host: '_channelops.portal.acme.com', value: 'channelops-verify=org-1' },
    ]);
    orgFindFirst.mockResolvedValueOnce({ customDomain: null });
    expect(((await (await send('GET', '/custom-domain')).json()) as { dnsRecords: unknown[] }).dnsRecords).toEqual([]);
  });

  it('verifies ownership from the TXT record, and saves nothing when it does not match or cannot be read', async () => {
    orgFindFirst.mockResolvedValue({ customDomain: 'portal.acme.com' });
    resolveTxt.mockResolvedValueOnce([['channelops-verify=org-1']]);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('POST', '/custom-domain/verify')).json()).toMatchObject({ verified: true });
    expect(setOf(calls)).toMatchObject({ customDomainVerified: true, customDomainVerifiedAt: expect.any(Date) });

    resolveTxt.mockResolvedValueOnce([['something-else']]);
    expect(await (await send('POST', '/custom-domain/verify')).json()).toMatchObject({ verified: false });
    resolveTxt.mockRejectedValueOnce(new Error('ENOTFOUND'));
    expect(await (await send('POST', '/custom-domain/verify')).json()).toMatchObject({ verified: false });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('answers 400 when there is no custom domain to verify, and removes one on delete', async () => {
    orgFindFirst.mockResolvedValueOnce({ customDomain: null });
    expect((await send('POST', '/custom-domain/verify')).status).toBe(400);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('DELETE', '/custom-domain')).json()).toEqual({ ok: true });
    expect(setOf(calls)).toEqual({ customDomain: null, customDomainVerified: false, customDomainVerifiedAt: null });
  });
});
