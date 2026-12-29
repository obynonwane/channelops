import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';

const row = (over: Record<string, unknown>) => ({
  id: 'domain-1',
  orgId: 'org-1',
  domain: 'news.acme.example',
  resendDomainId: null,
  provider: 'fake',
  providerDomainId: null,
  status: 'pending',
  fromName: '',
  fromAddress: '',
  dnsRecords: null,
  isPrimary: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const db = {
  query: { orgEmailDomains: { findFirst: vi.fn() } },
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};
vi.mock('../database.js', () => ({ getDb: () => db }));
vi.mock('../services/active-email-provider.js', () => ({ readActiveEmailProvider: async () => 'resend' }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_owner');
    await next();
  }),
}));

let inserted: Record<string, unknown> | undefined;
let updated: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  inserted = undefined;
  updated = [];
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('EMAIL_PROVIDER', 'fake');
  vi.stubEnv('RESEND_API_KEY', '');
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('no network in this test'))),
  );
  const selectChain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn() };
  selectChain.from.mockReturnValue(selectChain);
  selectChain.where.mockReturnValue(selectChain);
  selectChain.orderBy.mockReturnValue(selectChain);
  selectChain.limit.mockResolvedValue([]);
  db.select.mockReturnValue(selectChain);
  db.query.orgEmailDomains.findFirst.mockResolvedValue(undefined);
  db.insert.mockReturnValue({
    values: (values: Record<string, unknown>) => {
      inserted = values;
      return { returning: () => Promise.resolve([row(values)]) };
    },
  });
  const updateChain = { set: vi.fn(), where: vi.fn(), returning: vi.fn() };
  updateChain.set.mockImplementation((values: Record<string, unknown>) => {
    updated.push(values);
    return updateChain;
  });
  updateChain.where.mockReturnValue(updateChain);
  updateChain.returning.mockResolvedValue([row({})]);
  db.update.mockReturnValue(updateChain);
  db.delete.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function buildApp() {
  const { emailDomainsRoute } = await import('../routes/email-domains.js');
  const app = new Hono();
  app.route('/api/email-domains', emailDomainsRoute);
  return app;
}
const post = (app: Hono, path: string, body?: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

describe('email domain routes go through the provider that holds the domain', () => {
  it('registers a new domain with the chosen provider and records which one holds it', async () => {
    const app = await buildApp();
    const res = await post(app, '/api/email-domains', { domain: 'news.acme.example' });
    expect(res.status).toBe(201);
    expect(inserted).toMatchObject({ provider: 'fake', providerDomainId: expect.stringMatching(/^fake-dom-/) });
    expect(inserted?.['dnsRecords']).toEqual([expect.objectContaining({ type: 'TXT', status: 'pending' })]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads the records of a domain from its own provider', async () => {
    const { getEmailProvider } = await import('../services/email-providers/registry.js');
    const held = await getEmailProvider('fake').domains!.register('news.acme.example');
    db.query.orgEmailDomains.findFirst.mockResolvedValue(row({ providerDomainId: held.providerDomainId }));
    const app = await buildApp();
    const res = await app.request('/api/email-domains/domain-1/dns');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { verified: boolean; records: unknown[] };
    expect(json.verified).toBe(false);
    expect(json.records).toHaveLength(1);
  });

  it('adds the plain-language checks to the answer', async () => {
    const { getEmailProvider } = await import('../services/email-providers/registry.js');
    const held = await getEmailProvider('fake').domains!.register('news.acme.example');
    db.query.orgEmailDomains.findFirst.mockResolvedValue(row({ providerDomainId: held.providerDomainId }));
    const app = await buildApp();
    const json = (await (await app.request('/api/email-domains/domain-1/dns')).json()) as {
      checks: { key: string; state: string }[];
    };
    expect(json.checks.map((c) => c.key)).toEqual(['signing', 'returnAddress', 'spf', 'dmarc']);
    expect(json.checks.find((c) => c.key === 'dmarc')?.state).toBe('warning');
  });

  it('keeps using the provider a domain was registered with, whatever EMAIL_PROVIDER says now', async () => {
    const { getEmailProvider } = await import('../services/email-providers/registry.js');
    const held = await getEmailProvider('fake').domains!.register('news.acme.example');
    vi.stubEnv('EMAIL_PROVIDER', '');
    db.query.orgEmailDomains.findFirst.mockResolvedValue(row({ providerDomainId: held.providerDomainId }));
    const app = await buildApp();
    const res = await post(app, '/api/email-domains/domain-1/verify');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { verified: boolean }).verified).toBe(true);
    expect(updated.some((u) => u['status'] === 'verified')).toBe(true);
  });

  it('removes the domain from its provider and from our list', async () => {
    const { getEmailProvider } = await import('../services/email-providers/registry.js');
    const provider = getEmailProvider('fake');
    const held = await provider.domains!.register('news.acme.example');
    db.query.orgEmailDomains.findFirst.mockResolvedValue(row({ providerDomainId: held.providerDomainId }));
    const app = await buildApp();
    const res = await app.request('/api/email-domains/domain-1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    await expect(provider.domains!.read(held.providerDomainId)).rejects.toThrow();
  });

  it('says in plain words when a domain has no provider id yet', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(row({ providerDomainId: null }));
    const app = await buildApp();
    const res = await app.request('/api/email-domains/domain-1/dns');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/not yet registered/i);
  });
});
