import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── mock DB ───────────────────────────────────────────────────────────────────

const mockDomainRow = {
  id: 'domain-1',
  orgId: 'org-1',
  domain: 'mail.example.com',
  resendDomainId: 'resend-id-1',
  status: 'pending',
  fromName: '',
  fromAddress: '',
  dnsRecords: null,
  isPrimary: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const db = {
  query: {
    orgEmailDomains: {
      findFirst: vi.fn(),
    },
  },
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

vi.mock('../database.js', () => ({ getDb: () => db }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_owner');
    await next();
  }),
}));

// ── mock fetch for Resend ─────────────────────────────────────────────────────

const mockResendResponse = {
  id: 'resend-id-1',
  name: 'mail.example.com',
  status: 'pending',
  records: [
    {
      record: 'SPF',
      name: 'mail.example.com',
      type: 'TXT',
      value: 'v=spf1 include:resend.com ~all',
      ttl: '3600',
      status: 'pending',
    },
  ],
};

function mockFetch(ok = true, data = mockResendResponse) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok,
      json: () => Promise.resolve(data),
      text: () => Promise.resolve(JSON.stringify(data)),
    }),
  );
}

// ── setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'test-resend-key');

  // Default chainable select mock
  const selectChain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn() };
  selectChain.from.mockReturnValue(selectChain);
  selectChain.where.mockReturnValue(selectChain);
  selectChain.orderBy.mockReturnValue(selectChain);
  selectChain.limit.mockReturnValue(Promise.resolve([]));
  db.select.mockReturnValue(selectChain);

  // Default update chain
  const updateChain = { set: vi.fn(), where: vi.fn(), returning: vi.fn() };
  updateChain.set.mockReturnValue(updateChain);
  updateChain.where.mockReturnValue(updateChain);
  updateChain.returning.mockResolvedValue([mockDomainRow]);
  db.update.mockReturnValue(updateChain);

  // Default delete chain
  const deleteChain = { where: vi.fn().mockResolvedValue(undefined) };
  db.delete.mockReturnValue(deleteChain);
});

// ── import route after mocks ──────────────────────────────────────────────────

async function buildApp() {
  const { emailDomainsRoute } = await import('../routes/email-domains.js');
  const app = new Hono();
  app.route('/api/email-domains', emailDomainsRoute);
  return app;
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/email-domains', () => {
  it('returns empty list when org has no domains', async () => {
    const selectChain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn() };
    selectChain.from.mockReturnValue(selectChain);
    selectChain.where.mockReturnValue(selectChain);
    selectChain.orderBy.mockResolvedValue([]);
    db.select.mockReturnValue(selectChain);

    const app = await buildApp();
    const res = await app.request('/api/email-domains');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { domains: unknown[] };
    expect(json.domains).toEqual([]);
  });

  it('returns list of domains', async () => {
    const selectChain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn() };
    selectChain.from.mockReturnValue(selectChain);
    selectChain.where.mockReturnValue(selectChain);
    selectChain.orderBy.mockResolvedValue([mockDomainRow]);
    db.select.mockReturnValue(selectChain);

    const app = await buildApp();
    const res = await app.request('/api/email-domains');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { domains: (typeof mockDomainRow)[] };
    expect(json.domains).toHaveLength(1);
    expect(json.domains[0]!.domain).toBe('mail.example.com');
  });
});

describe('POST /api/email-domains', () => {
  it('registers a new domain and marks it primary if it is the first', async () => {
    mockFetch(true);
    db.query.orgEmailDomains.findFirst.mockResolvedValue(null); // not a duplicate

    // count query returns 0 existing domains → isPrimary = true
    const countChain = { from: vi.fn(), where: vi.fn() };
    countChain.from.mockReturnValue(countChain);
    countChain.where.mockResolvedValue([]);
    db.select.mockReturnValue(countChain);

    const insertChain = { values: vi.fn(), returning: vi.fn() };
    insertChain.values.mockReturnValue(insertChain);
    insertChain.returning.mockResolvedValue([{ ...mockDomainRow, isPrimary: true }]);
    db.insert.mockReturnValue(insertChain);

    const app = await buildApp();
    const res = await app.request('/api/email-domains', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'mail.example.com' }),
    });

    expect(res.status).toBe(201);
    const json = (await res.json()) as { domain: typeof mockDomainRow };
    expect(json.domain.domain).toBe('mail.example.com');
  });

  it('returns 409 if domain already registered', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(mockDomainRow);

    const app = await buildApp();
    const res = await app.request('/api/email-domains', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'mail.example.com' }),
    });

    expect(res.status).toBe(409);
  });

  it('returns 502 if Resend API fails', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(null);
    const countChain = { from: vi.fn(), where: vi.fn() };
    countChain.from.mockReturnValue(countChain);
    countChain.where.mockResolvedValue([]);
    db.select.mockReturnValue(countChain);

    mockFetch(false, { id: '', name: '', status: 'error', records: [] });

    const app = await buildApp();
    const res = await app.request('/api/email-domains', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'bad.example.com' }),
    });

    expect(res.status).toBe(502);
  });

  it('returns 400 for missing domain field', async () => {
    const app = await buildApp();
    const res = await app.request('/api/email-domains', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/email-domains/:id/dns', () => {
  it('returns DNS records from Resend and syncs status', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(mockDomainRow);
    mockFetch(true, { ...mockResendResponse, status: 'verified' });

    const updateChain = { set: vi.fn(), where: vi.fn() };
    updateChain.set.mockReturnValue(updateChain);
    updateChain.where.mockResolvedValue(undefined);
    db.update.mockReturnValue(updateChain);

    const app = await buildApp();
    const res = await app.request('/api/email-domains/domain-1/dns');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { verified: boolean; records: unknown[] };
    expect(json.verified).toBe(true);
    expect(json.records).toHaveLength(1);
  });

  it('returns 404 for unknown domain', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(null);
    const app = await buildApp();
    const res = await app.request('/api/email-domains/no-such/dns');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/email-domains/:id/verify', () => {
  it('triggers verification and returns updated status', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(mockDomainRow);
    const verifyFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}), text: () => Promise.resolve('') }) // POST /verify
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ ...mockResendResponse, status: 'verified' }),
        text: () => Promise.resolve(''),
      }); // GET /domain
    vi.stubGlobal('fetch', verifyFetch);

    const updateChain = { set: vi.fn(), where: vi.fn() };
    updateChain.set.mockReturnValue(updateChain);
    updateChain.where.mockResolvedValue(undefined);
    db.update.mockReturnValue(updateChain);

    const app = await buildApp();
    const res = await app.request('/api/email-domains/domain-1/verify', { method: 'POST' });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { verified: boolean };
    expect(json.verified).toBe(true);
  });
});

describe('DELETE /api/email-domains/:id', () => {
  it('removes domain from Resend and DB, auto-promotes next domain to primary', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue({ ...mockDomainRow, isPrimary: true });
    mockFetch(true);

    const deleteChain = { where: vi.fn().mockResolvedValue(undefined) };
    db.delete.mockReturnValue(deleteChain);

    // Remaining domains after delete
    const selectChain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn() };
    selectChain.from.mockReturnValue(selectChain);
    selectChain.where.mockReturnValue(selectChain);
    selectChain.orderBy.mockReturnValue(selectChain);
    selectChain.limit.mockResolvedValue([{ id: 'domain-2' }]);
    db.select.mockReturnValue(selectChain);

    const app = await buildApp();
    const res = await app.request('/api/email-domains/domain-1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    // update was called to promote domain-2
    expect(db.update).toHaveBeenCalled();
  });

  it('returns 404 for unknown domain', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(null);
    const app = await buildApp();
    const res = await app.request('/api/email-domains/no-such', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });
});
