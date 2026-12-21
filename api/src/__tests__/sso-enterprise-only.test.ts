import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const saveSsoConfig = vi.fn();
const getUserOrgRole = vi.fn();
const getOrgPlan = vi.fn();
const findSsoConfigByEmailDomainAcrossOrgs = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}), getOwnerDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../repositories/plan-limits.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrgPlan,
}));
vi.mock('../repositories/sso-configs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveSsoConfig,
  getSsoConfig: vi.fn().mockResolvedValue({ emailDomain: 'acme.com', emailDomainVerified: false }),
  findSsoConfigByEmailDomainAcrossOrgs,
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserOrgRole,
}));

const { securityRoute } = await import('../routes/security.js');
const { samlRoute } = await import('../routes/saml.js');
const app = new Hono().route('/api/security', securityRoute).route('/api/auth/saml', samlRoute);

const config = {
  orgId: 'org-1',
  idpSsoUrl: 'https://idp.example.com/sso',
  idpCertificate: 'CERT',
  emailDomain: 'acme.com',
  emailDomainVerified: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  getUserOrgRole.mockResolvedValue({ orgRole: 'org_admin' });
  findSsoConfigByEmailDomainAcrossOrgs.mockResolvedValue(config);
});

describe('SSO is an Enterprise feature', () => {
  it('refuses to save SSO settings on any other plan, saying how to get it', async () => {
    getOrgPlan.mockResolvedValue('seat');
    const res = await app.request('/api/security/sso', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idpSsoUrl: 'https://idp.example.com/sso', emailDomain: 'acme.com' }),
    });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toMatch(/Enterprise plan/);
    expect(saveSsoConfig).not.toHaveBeenCalled();
  });

  it('refuses to check the DNS record on any other plan', async () => {
    getOrgPlan.mockResolvedValue('trial');
    const res = await app.request('/api/security/sso/verify-domain', { method: 'POST' });
    expect(res.status).toBe(402);
  });

  it('lets an Enterprise organisation save SSO settings', async () => {
    getOrgPlan.mockResolvedValue('enterprise');
    const res = await app.request('/api/security/sso', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idpSsoUrl: 'https://idp.example.com/sso', emailDomain: 'acme.com' }),
    });
    expect(res.status).toBe(200);
    expect(saveSsoConfig).toHaveBeenCalled();
  });

  it('treats an organisation that is no longer on Enterprise as having no SSO at sign-in', async () => {
    getOrgPlan.mockResolvedValue('seat');
    expect((await app.request('/api/auth/saml/discover?email=dana@acme.com')).status).toBe(404);
    getOrgPlan.mockResolvedValue('enterprise');
    expect((await app.request('/api/auth/saml/discover?email=dana@acme.com')).status).toBe(200);
  });
});
