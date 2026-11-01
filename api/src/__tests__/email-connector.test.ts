/**
 * Unit tests for the Email connector route — DNS verification flow.
 *
 * We test the DNS verification logic in isolation by mocking the dns module
 * and invoking the route handlers directly via Hono's test utilities.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─── DNS mock must come before any imports that load the route ─────────────────
vi.mock('node:dns/promises', () => ({
  default: {
    resolveTxt: vi.fn(),
    resolveMx: vi.fn(),
  },
  resolveTxt: vi.fn(),
  resolveMx: vi.fn(),
}));

vi.mock('../database.js', () => ({
  getDb: vi.fn(() => ({})),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { get: (k: string) => string; set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-test');
    c.set('userId', 'user-test');
    await next();
  }),
}));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({
    id: 'conn-email-1',
    meta: { domain: 'example.com', fromName: 'Acme', fromEmail: 'hello@example.com', dnsVerified: false },
  }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn().mockResolvedValue({
    id: 'conn-email-1',
    meta: { domain: 'example.com', fromName: 'Acme', fromEmail: 'hello@example.com', dnsVerified: false },
  }),
  updatePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
}));

import dns from 'node:dns/promises';
import { emailRoute } from '../routes/connectors/email.js';
import { updatePlatformConnectionMeta, getPlatformConnection } from '../repositories/platform-connections.js';

// Helper: call a Hono route via fetch() using app.request
async function callRoute(method: string, path: string, body?: unknown): Promise<Response> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const request = new Request(`http://localhost${path}`, init);
  return emailRoute.fetch(request);
}

// ─── GET /connections/:id/dns ─────────────────────────────────────────────────

describe('GET /connections/:id/dns', () => {
  it('returns 4 DNS records with verified=false by default', async () => {
    const res = await callRoute('GET', '/connections/conn-email-1/dns');
    const data = await res.json() as { records: Array<{ type: string; name: string; verified: boolean }> };

    expect(data.records).toHaveLength(4);
    expect(data.records.every(r => r.verified === false)).toBe(true);
  });

  it('includes SPF, DKIM, DMARC and MX records', async () => {
    const res = await callRoute('GET', '/connections/conn-email-1/dns');
    const data = await res.json() as { records: Array<{ type: string; name: string }> };

    const names = data.records.map(r => r.name);
    expect(names).toContain('@');
    expect(names).toContain('resend._domainkey');
    expect(names).toContain('_dmarc');

    const types = data.records.map(r => r.type);
    expect(types).toContain('TXT');
    expect(types).toContain('MX');
  });

  it('returns 404 when connection not found', async () => {
    vi.mocked(getPlatformConnection).mockResolvedValueOnce(undefined as never);
    const res = await callRoute('GET', '/connections/missing/dns');
    expect(res.status).toBe(404);
  });
});

// ─── POST /connections/:id/verify ─────────────────────────────────────────────

describe('POST /connections/:id/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset to default: connection exists
    vi.mocked(getPlatformConnection).mockResolvedValue({
      id: 'conn-email-1',
      meta: { domain: 'example.com', fromName: 'Acme', fromEmail: 'hello@example.com', dnsVerified: false },
    } as never);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns verified=true when all DNS records pass', async () => {
    // SPF: resolveTxt('@') returns a record including resend
    vi.mocked(dns.resolveTxt)
      .mockResolvedValueOnce([['v=spf1 include:_spf.resend.com ~all']])  // SPF at @
      .mockResolvedValueOnce([['v=DKIM1; k=rsa; p=xxx']])                // DKIM at resend._domainkey
      .mockResolvedValueOnce([['v=DMARC1; p=none']]);                    // DMARC at _dmarc
    vi.mocked(dns.resolveMx).mockResolvedValueOnce([
      { exchange: 'feedback-smtp.resend.com', priority: 10 },
    ]);

    const res = await callRoute('POST', '/connections/conn-email-1/verify');
    const data = await res.json() as { verified: boolean; records: Array<{ verified: boolean }> };

    expect(res.status).toBe(200);
    expect(data.verified).toBe(true);
    expect(data.records.every(r => r.verified)).toBe(true);
  });

  it('returns verified=false when SPF is missing', async () => {
    vi.mocked(dns.resolveTxt)
      .mockResolvedValueOnce([['v=spf1 include:other.com ~all']])  // SPF at @ but no resend
      .mockResolvedValueOnce([['v=DKIM1; p=xxx']])                 // DKIM OK
      .mockResolvedValueOnce([['v=DMARC1; p=none']]);              // DMARC OK
    vi.mocked(dns.resolveMx).mockResolvedValueOnce([
      { exchange: 'feedback-smtp.resend.com', priority: 10 },
    ]);

    const res = await callRoute('POST', '/connections/conn-email-1/verify');
    const data = await res.json() as { verified: boolean };

    expect(data.verified).toBe(false);
  });

  it('returns verified=false when any DNS lookup throws (NXDOMAIN)', async () => {
    vi.mocked(dns.resolveTxt).mockRejectedValue(new Error('ENOTFOUND'));
    vi.mocked(dns.resolveMx).mockRejectedValue(new Error('ENOTFOUND'));

    const res = await callRoute('POST', '/connections/conn-email-1/verify');
    const data = await res.json() as { verified: boolean };

    expect(data.verified).toBe(false);
  });

  it('persists dnsVerified=true when all records pass', async () => {
    vi.mocked(dns.resolveTxt)
      .mockResolvedValueOnce([['v=spf1 include:_spf.resend.com ~all']])
      .mockResolvedValueOnce([['v=DKIM1; p=xxx']])
      .mockResolvedValueOnce([['v=DMARC1; p=none']]);
    vi.mocked(dns.resolveMx).mockResolvedValueOnce([
      { exchange: 'feedback-smtp.resend.com', priority: 10 },
    ]);

    await callRoute('POST', '/connections/conn-email-1/verify');

    expect(updatePlatformConnectionMeta).toHaveBeenCalledWith(
      expect.anything(),
      'conn-email-1',
      'org-test',
      expect.objectContaining({ dnsVerified: true })
    );
  });

  it('does not persist when already verified', async () => {
    vi.mocked(getPlatformConnection).mockResolvedValueOnce({
      id: 'conn-email-1',
      meta: { domain: 'example.com', fromName: 'Acme', fromEmail: 'hello@example.com', dnsVerified: true },
    } as never);
    vi.mocked(dns.resolveTxt)
      .mockResolvedValueOnce([['v=spf1 include:_spf.resend.com ~all']])
      .mockResolvedValueOnce([['v=DKIM1; p=xxx']])
      .mockResolvedValueOnce([['v=DMARC1; p=none']]);
    vi.mocked(dns.resolveMx).mockResolvedValueOnce([
      { exchange: 'feedback-smtp.resend.com', priority: 10 },
    ]);

    await callRoute('POST', '/connections/conn-email-1/verify');

    // updatePlatformConnectionMeta should NOT be called since already verified
    expect(updatePlatformConnectionMeta).not.toHaveBeenCalled();
  });

  it('returns 404 when connection not found', async () => {
    vi.mocked(getPlatformConnection).mockResolvedValueOnce(undefined as never);
    const res = await callRoute('POST', '/connections/missing/verify');
    expect(res.status).toBe(404);
  });

  it('returns all four records with type and name fields', async () => {
    vi.mocked(dns.resolveTxt).mockRejectedValue(new Error('NXDOMAIN'));
    vi.mocked(dns.resolveMx).mockRejectedValue(new Error('NXDOMAIN'));

    const res = await callRoute('POST', '/connections/conn-email-1/verify');
    const data = await res.json() as { records: Array<{ type: string; name: string; verified: boolean }> };

    expect(data.records).toHaveLength(4);
    const types = new Set(data.records.map(r => r.type));
    expect(types.has('TXT')).toBe(true);
    expect(types.has('MX')).toBe(true);
  });
});

// ─── POST /connect ────────────────────────────────────────────────────────────

describe('POST /connect', () => {
  it('creates email connection with pending status', async () => {
    const res = await callRoute('POST', '/connect', {
      domain: 'example.com',
      fromName: 'Acme Corp',
      fromEmail: 'hello@example.com',
    });

    expect(res.status).toBe(201);
    const data = await res.json() as { connectionId: string };
    expect(data.connectionId).toBe('conn-email-1');
  });

  it('rejects invalid fromEmail', async () => {
    const res = await callRoute('POST', '/connect', {
      domain: 'example.com',
      fromName: 'Acme',
      fromEmail: 'not-an-email',
    });
    expect(res.status).toBe(400);
  });

  it('rejects missing domain', async () => {
    const res = await callRoute('POST', '/connect', {
      fromName: 'Acme',
      fromEmail: 'hello@example.com',
    });
    expect(res.status).toBe(400);
  });
});
