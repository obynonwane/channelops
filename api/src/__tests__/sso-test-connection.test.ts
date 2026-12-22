import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { generate } from 'selfsigned';

const getSsoConfig = vi.fn();
const getUserOrgRole = vi.fn();
const getOrg = vi.fn();
const setSsoOnly = vi.fn();
const startTestSignIn = vi.fn();
const saveSsoConfig = vi.fn();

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
  getSsoConfig,
  saveSsoConfig,
}));
vi.mock('../repositories/orgs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrg,
  setSsoOnly,
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserOrgRole,
}));
vi.mock('../services/saml-test-connection.js', () => ({ startTestSignIn }));

const { securityRoute } = await import('../routes/security.js');
const app = new Hono().route('/api/security', securityRoute);
const call = (method: string, path: string, body?: unknown) =>
  app.request(`/api/security${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const base = {
  id: 'c1',
  provider: 'saml',
  idpEntityId: 'e',
  idpMetadataUrl: null,
  idpSsoUrl: 'https://idp.example.com/sso',
  emailDomain: 'acme.test',
  emailDomainVerified: true,
  idpMetadataXml: null,
  ssoTestedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

beforeEach(() => {
  vi.resetAllMocks();
  process.env['BETTER_AUTH_URL'] = 'https://api.example.com';
  getUserOrgRole.mockResolvedValue({ orgRole: 'org_admin' });
  getOrg.mockResolvedValue({ ssoOnly: false });
});

describe('GET /api/security/sso', () => {
  it('gives the reply address and identifier even before SSO is set up', async () => {
    getSsoConfig.mockResolvedValue(undefined);
    const body = (await (await call('GET', '/sso')).json()) as {
      config: unknown;
      serviceProvider: { replyUrl: string; identifier: string };
    };
    expect(body.config).toBeNull();
    expect(body.serviceProvider).toEqual({
      replyUrl: 'https://api.example.com/api/auth/saml/callback/org-1',
      identifier: 'https://api.example.com/api/auth/saml/metadata/org-1',
    });
  });

  it('gives when the latest certificate expires and when the connection was last tested', async () => {
    const cert = (
      await generate([{ name: 'commonName', value: 'idp' }], {
        keySize: 2048,
        algorithm: 'sha256',
        notAfterDate: new Date(Date.now() + 20 * 86_400_000),
      })
    ).cert;
    const tested = new Date('2026-12-01T10:00:00Z');
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: cert, ssoTestedAt: tested });
    const { config } = (await (await call('GET', '/sso')).json()) as {
      config: { certificateExpiresAt: string; testedAt: string };
    };
    const days = (new Date(config.certificateExpiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(19);
    expect(days).toBeLessThan(21);
    expect(config.testedAt).toBe(tested.toISOString());
  });
});

describe('POST /api/security/sso/test', () => {
  it('returns the address of the provider for an admin', async () => {
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'x' });
    startTestSignIn.mockResolvedValue('https://idp.example.com/sso?SAMLRequest=abc');
    const res = await call('POST', '/sso/test');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://idp.example.com/sso?SAMLRequest=abc' });
    expect(startTestSignIn).toHaveBeenCalledWith({}, 'org-1', expect.anything(), 'user-1');
  });

  it('refuses people who are not owners or admins', async () => {
    getUserOrgRole.mockResolvedValue({ orgRole: null });
    expect((await call('POST', '/sso/test')).status).toBe(403);
    expect(startTestSignIn).not.toHaveBeenCalled();
  });

  it('says what is missing: provider details, or a verified email domain', async () => {
    getSsoConfig.mockResolvedValue(undefined);
    const none = await call('POST', '/sso/test');
    expect(none.status).toBe(400);
    expect(((await none.json()) as { error: string }).error).toContain('identity provider details');
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'x', emailDomainVerified: false });
    const unverified = await call('POST', '/sso/test');
    expect(unverified.status).toBe(400);
    expect(((await unverified.json()) as { error: string }).error).toContain('email domain');
    expect(startTestSignIn).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/security/sso/sso-only', () => {
  beforeEach(() => getUserOrgRole.mockResolvedValue({ orgRole: 'org_owner' }));

  it('refuses turning it on before a test has passed, with a plain message', async () => {
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'x', ssoTestedAt: null });
    const res = await call('PATCH', '/sso/sso-only', { ssoOnly: true });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('Test connection');
    expect(setSsoOnly).not.toHaveBeenCalled();
  });

  it('turns it on once a test has passed', async () => {
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'x', ssoTestedAt: new Date() });
    expect((await call('PATCH', '/sso/sso-only', { ssoOnly: true })).status).toBe(200);
    expect(setSsoOnly).toHaveBeenCalledWith({}, 'org-1', true);
  });

  it('always lets it be turned off', async () => {
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'x', ssoTestedAt: null });
    expect((await call('PATCH', '/sso/sso-only', { ssoOnly: false })).status).toBe(200);
    expect(setSsoOnly).toHaveBeenCalledWith({}, 'org-1', false);
  });
});

describe('POST /api/security/sso/test when the test cannot start', () => {
  it('answers in plain words', async () => {
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'x' });
    startTestSignIn.mockRejectedValue(new Error('Could not start the test'));
    const res = await call('POST', '/sso/test');
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain('Check your provider details');
  });
});

describe('PUT /api/security/sso when SSO only is on', () => {
  const change = { idpEntityId: 'e', idpSsoUrl: 'https://idp.example.com/sso', idpCertificate: 'cert' };

  it('turns SSO only off, because the changed settings have not been tested, and says so', async () => {
    getOrg.mockResolvedValue({ ssoOnly: true });
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'cert' });
    const res = await call('PUT', '/sso', change);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ssoOnlyTurnedOff: boolean }).ssoOnlyTurnedOff).toBe(true);
    expect(setSsoOnly).toHaveBeenCalledWith({}, 'org-1', false);
  });

  it('leaves it alone when SSO only was already off', async () => {
    getOrg.mockResolvedValue({ ssoOnly: false });
    getSsoConfig.mockResolvedValue({ ...base, idpCertificate: 'cert' });
    const res = await call('PUT', '/sso', change);
    expect(((await res.json()) as { ssoOnlyTurnedOff: boolean }).ssoOnlyTurnedOff).toBe(false);
    expect(setSsoOnly).not.toHaveBeenCalled();
  });
});
