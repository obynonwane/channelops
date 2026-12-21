import { describe, it, expect, vi, beforeEach } from 'vitest';
import { chain } from './helpers/db-chain.js';

const ssoFindFirst = vi.fn();
const baFindFirst = vi.fn();
const usersFindFirst = vi.fn();
const insert = vi.fn();
const validatePostResponseAsync = vi.fn();
const startSeatAllowance = vi.fn();
const getAuthorizeUrlAsync = vi.fn();

vi.mock('@node-saml/node-saml', () => ({
  SAML: class {
    validatePostResponseAsync = validatePostResponseAsync;
    getAuthorizeUrlAsync = getAuthorizeUrlAsync;
  },
}));
vi.mock('../auth.js', () => ({
  getAuth: () => ({
    $context: Promise.resolve({
      secret: 'test-secret',
      authCookies: {
        sessionToken: { name: 'better-auth.session_token', attributes: { httpOnly: true, sameSite: 'lax', path: '/' } },
      },
    }),
  }),
}));
const getOrgPlan = vi.fn();
vi.mock('../repositories/plan-limits.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrgPlan,
}));
vi.mock('../services/allowance.js', () => ({ startSeatAllowance }));
vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      ssoConfigs: { findFirst: ssoFindFirst },
      baUser: { findFirst: baFindFirst },
      users: { findFirst: usersFindFirst },
    },
    insert,
  }),
}));

const { samlRoute } = await import('../routes/saml.js');
const { baUser, baSession, users } = await import('../db/index.js');

const config = {
  orgId: 'org-1',
  idpSsoUrl: 'https://idp.example.com/sso',
  idpCertificate: 'CERT',
  emailDomain: 'acme.com',
  emailDomainVerified: true,
};
const inserts: { table: unknown; values: unknown }[] = [];
const callback = (orgId = 'org-1') =>
  samlRoute.request(`/callback/${orgId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ SAMLResponse: 'resp' }).toString(),
  });
const location = (res: Response) => res.headers.get('location') ?? '';

beforeEach(() => {
  vi.resetAllMocks();
  inserts.length = 0;
  insert.mockImplementation((table: unknown) => ({
    values: (values: unknown) => {
      inserts.push({ table, values });
      return chain(undefined).builder;
    },
  }));
  ssoFindFirst.mockResolvedValue(config);
  getOrgPlan.mockResolvedValue('enterprise');
  validatePostResponseAsync.mockResolvedValue({ profile: { nameID: 'dana@acme.com', displayName: 'Dana' } });
});

describe('discover, metadata and login', () => {
  it('finds the organisation for an email domain that has SSO set up', async () => {
    expect((await samlRoute.request('/discover?email=nobody')).status).toBe(400);
    ssoFindFirst.mockResolvedValueOnce(undefined);
    expect((await samlRoute.request('/discover?email=a@nowhere.com')).status).toBe(404);
    expect(await (await samlRoute.request('/discover?email=Dana@Acme.com')).json()).toEqual({
      orgId: 'org-1',
      loginUrl: '/api/auth/saml/login/org-1',
    });
  });

  it('does not send people at a domain to an organisation that has not proved it owns the domain', async () => {
    ssoFindFirst.mockResolvedValueOnce({ ...config, emailDomainVerified: false });
    expect((await samlRoute.request('/discover?email=dana@acme.com')).status).toBe(404);
  });

  it('serves service-provider metadata that names the organisation', async () => {
    const res = await samlRoute.request('/metadata/org-1');
    expect(res.headers.get('content-type')).toContain('application/xml');
    const xml = await res.text();
    expect(xml).toContain('/api/auth/saml/callback/org-1');
    expect(xml).toContain('entityID="');
  });

  it('redirects to the identity provider, or refuses when SSO is not set up', async () => {
    getAuthorizeUrlAsync.mockResolvedValueOnce('https://idp.example.com/sso?SAMLRequest=x');
    const res = await samlRoute.request('/login/org-1');
    expect(location(res)).toBe('https://idp.example.com/sso?SAMLRequest=x');
    ssoFindFirst.mockResolvedValueOnce({ idpSsoUrl: null, idpCertificate: null });
    expect((await samlRoute.request('/login/org-1')).status).toBe(400);
  });
});

describe('callback', () => {
  it('sends the user back to sign-in when SSO is not configured, the assertion is invalid, or there is no email', async () => {
    ssoFindFirst.mockResolvedValueOnce(undefined);
    expect(location(await callback())).toContain('error=saml_not_configured');
    validatePostResponseAsync.mockRejectedValueOnce(new Error('bad signature'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(location(await callback())).toContain('error=saml_invalid');
    validatePostResponseAsync.mockResolvedValueOnce({ profile: {} });
    expect(location(await callback())).toContain('error=saml_no_email');
    expect(inserts).toHaveLength(0);
  });

  it('creates the account, the app user and a session for a first-time user, then signs them in', async () => {
    baFindFirst.mockResolvedValueOnce(undefined);
    usersFindFirst.mockResolvedValueOnce(undefined);
    const res = await callback();
    expect(inserts.map((i) => i.table)).toEqual([baUser, users, baSession]);
    expect(inserts[0]?.values).toMatchObject({ email: 'dana@acme.com', name: 'Dana', emailVerified: true });
    expect(inserts[1]?.values).toMatchObject({ email: 'dana@acme.com', orgId: 'org-1', orgRole: null });
    expect(inserts[2]?.values).toMatchObject({ userId: (inserts[0]?.values as { id: string }).id });
    expect(location(res)).toContain('/dashboard');
    expect(res.headers.get('set-cookie')).toContain('better-auth.session_token=');
    expect(startSeatAllowance).toHaveBeenCalledWith(
      expect.anything(),
      'org-1',
      (inserts[0]?.values as { id: string }).id,
    );
  });

  it('reuses the placeholder user that SCIM provisioned in the same organisation', async () => {
    baFindFirst.mockResolvedValueOnce(undefined);
    usersFindFirst.mockResolvedValueOnce({ id: 'scim-1', orgId: 'org-1' });
    const res = await callback();
    expect(inserts.map((i) => i.table)).toEqual([baUser, baSession]);
    expect(inserts[0]?.values).toMatchObject({ id: 'scim-1' });
    expect(startSeatAllowance).not.toHaveBeenCalled();
    expect(location(res)).toContain('/dashboard');
  });

  it('refuses a user who belongs to another organisation, creating nothing', async () => {
    baFindFirst.mockResolvedValueOnce(undefined);
    usersFindFirst.mockResolvedValueOnce({ id: 'u-x', orgId: 'org-other' });
    expect(location(await callback())).toContain('error=org_mismatch');
    baFindFirst.mockResolvedValueOnce({ id: 'u-y', email: 'dana@acme.com' });
    usersFindFirst.mockResolvedValueOnce({ id: 'u-y', orgId: 'org-other' });
    expect(location(await callback())).toContain('error=org_mismatch');
    expect(inserts).toHaveLength(0);
  });

  it('refuses an email outside the domain the organisation proved it owns, creating nothing', async () => {
    validatePostResponseAsync.mockResolvedValue({ profile: { nameID: 'victim@gmail.com' } });
    baFindFirst.mockResolvedValue(undefined);
    usersFindFirst.mockResolvedValue(undefined);
    expect(location(await callback())).toContain('error=saml_domain_mismatch');
    validatePostResponseAsync.mockResolvedValue({ profile: { nameID: 'dana@evil-acme.com' } });
    expect(location(await callback())).toContain('error=saml_domain_mismatch');
    expect(inserts).toHaveLength(0);
  });

  it('refuses every sign-in while the organisation has not verified its domain', async () => {
    ssoFindFirst.mockResolvedValue({ ...config, emailDomainVerified: false });
    baFindFirst.mockResolvedValue(undefined);
    usersFindFirst.mockResolvedValue(undefined);
    expect(location(await callback())).toContain('error=saml_domain_mismatch');
    expect(inserts).toHaveLength(0);
  });

  it('refuses a sign-in account that has no app user, instead of issuing it a session', async () => {
    baFindFirst.mockResolvedValueOnce({ id: 'u-z', email: 'dana@acme.com' });
    usersFindFirst.mockResolvedValueOnce(undefined);
    expect(location(await callback())).toContain('error=org_mismatch');
    expect(inserts).toHaveLength(0);
  });

  it('signs in an existing user of this organisation with a new session only', async () => {
    baFindFirst.mockResolvedValueOnce({ id: 'u-1', email: 'dana@acme.com' });
    usersFindFirst.mockResolvedValueOnce({ id: 'u-1', orgId: 'org-1' });
    const res = await callback();
    expect(inserts.map((i) => i.table)).toEqual([baSession]);
    expect(location(res)).toContain('/dashboard');
  });
});
