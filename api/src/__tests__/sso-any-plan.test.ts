import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const saveSsoConfig = vi.fn();
const getUserOrgRole = vi.fn();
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
vi.mock('../repositories/sso-configs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveSsoConfig,
  getSsoConfig: vi.fn().mockResolvedValue(undefined),
  findSsoConfigByEmailDomainAcrossOrgs,
}));
vi.mock('../repositories/orgs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrg: vi.fn().mockResolvedValue({ ssoOnly: false }),
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserOrgRole,
}));

const { securityRoute } = await import('../routes/security.js');
const { samlRoute } = await import('../routes/saml.js');
const app = new Hono().route('/api/security', securityRoute).route('/api/auth/saml', samlRoute);

beforeEach(() => {
  vi.clearAllMocks();
  getUserOrgRole.mockResolvedValue({ orgRole: 'org_admin' });
  findSsoConfigByEmailDomainAcrossOrgs.mockResolvedValue({
    orgId: 'org-1',
    idpSsoUrl: 'https://idp.example.com/sso',
    idpCertificate: 'CERT',
    emailDomain: 'acme.com',
    emailDomainVerified: true,
  });
});

describe('SSO is open to every plan (ADR 0020)', () => {
  it('lets an organisation on the seat plan save SSO settings', async () => {
    const res = await app.request('/api/security/sso', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idpSsoUrl: 'https://idp.example.com/sso', emailDomain: 'acme.com' }),
    });
    expect(res.status).toBe(200);
    expect(saveSsoConfig).toHaveBeenCalled();
  });

  it('finds the organisation at sign-in whatever its plan', async () => {
    expect((await app.request('/api/auth/saml/discover?email=dana@acme.com')).status).toBe(200);
  });
});
