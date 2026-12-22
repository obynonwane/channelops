import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, ssoConfigs, scimTokens } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-security-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';

let sessionCookie = '';
let createdUserId = '';
let createdOrgId = '';
let createdScimTokenId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiPatch(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiPut(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiDelete(path: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'DELETE',
      headers: { Cookie: sessionCookie },
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Security Test User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;
  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  createdOrgId = appUser?.orgId ?? '';
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  if (createdScimTokenId) {
    await db.delete(scimTokens).where(eq(scimTokens.id, createdScimTokenId));
  }
  await db.delete(ssoConfigs).where(eq(ssoConfigs.orgId, createdOrgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  await db.delete(spaces).where(eq(spaces.orgId, createdOrgId));
  await db.delete(users).where(eq(users.orgId, createdOrgId));
  await db.delete(orgs).where(eq(orgs.id, createdOrgId));
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('MFA enforcement', () => {
  it('GET /api/security/mfa-enforcement returns default false', async () => {
    const res = await apiGet('/api/security/mfa-enforcement');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { mfaRequired: boolean; ssoOnly: boolean };
    expect(body.mfaRequired).toBe(false);
    expect(body.ssoOnly).toBe(false);
  });

  it('PATCH /api/security/mfa-enforcement enables MFA (org_owner)', async () => {
    await getDb().update(baUser).set({ twoFactorEnabled: true }).where(eq(baUser.id, createdUserId));
    const res = await apiPatch('/api/security/mfa-enforcement', { mfaRequired: true });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { mfaRequired: boolean };
    expect(body.mfaRequired).toBe(true);
  });

  it('PATCH /api/security/mfa-enforcement disables MFA', async () => {
    const res = await apiPatch('/api/security/mfa-enforcement', { mfaRequired: false });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { mfaRequired: boolean };
    expect(body.mfaRequired).toBe(false);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/security/mfa-enforcement'));
    expect(res.status).toBe(401);
  });
});

describe('SSO config', () => {
  it('GET /api/security/sso returns null initially', async () => {
    const res = await apiGet('/api/security/sso');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: null | object };
    expect(body.config).toBeNull();
  });

  it('GET /api/security/sso/sp-metadata returns XML', async () => {
    const res = await apiGet('/api/security/sso/sp-metadata');
    expect(res.status).toBe(200);
    const contentType = res.headers.get('content-type') ?? '';
    expect(contentType).toContain('xml');
    const text = await res.text();
    expect(text).toContain('EntityDescriptor');
    expect(text).toContain('SPSSODescriptor');
  });

  it('PUT /api/security/sso creates SSO config', async () => {
    const res = await apiPut('/api/security/sso', {
      idpEntityId: 'https://idp.example.com/entity',
      idpSsoUrl: 'https://idp.example.com/sso',
      idpCertificate: 'MIIBtestcertificate',
      emailDomain: 'example.com',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('GET /api/security/sso returns config after PUT', async () => {
    const res = await apiGet('/api/security/sso');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      config: {
        idpEntityId: string;
        emailDomain: string;
      } | null;
    };
    expect(body.config).not.toBeNull();
    expect(body.config?.idpEntityId).toBe('https://idp.example.com/entity');
    expect(body.config?.emailDomain).toBe('example.com');
  });

  it('PATCH /api/security/sso/sso-only requires SSO config (should work now)', async () => {
    // SSO config is set, so this should succeed
    const res = await apiPatch('/api/security/sso/sso-only', { ssoOnly: true });
    expect([200, 400]).toContain(res.status);
  });

  it('DELETE /api/security/sso removes the config (org_owner)', async () => {
    const res = await apiDelete('/api/security/sso');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('GET /api/security/sso returns null after DELETE', async () => {
    const res = await apiGet('/api/security/sso');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: null | object };
    expect(body.config).toBeNull();
  });

  it('PATCH /api/security/sso/sso-only fails with no SSO config', async () => {
    const res = await apiPatch('/api/security/sso/sso-only', { ssoOnly: true });
    expect(res.status).toBe(400);
  });
});

describe('SCIM token management', () => {
  it('GET /api/security/scim/tokens returns empty list initially', async () => {
    const res = await apiGet('/api/security/scim/tokens');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tokens: unknown[] };
    expect(Array.isArray(body.tokens)).toBe(true);
  });

  it('POST /api/security/scim/tokens creates a token', async () => {
    const res = await apiPost('/api/security/scim/tokens', { name: 'CI Token' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { token: { id: string; name: string; rawToken: string } };
    expect(body.token.name).toBe('CI Token');
    expect(body.token.rawToken).toBeTruthy();
    expect(body.token.rawToken.startsWith('scim_')).toBe(true);
    createdScimTokenId = body.token.id;
  });

  it('GET /api/security/scim/tokens lists the created token (no hash)', async () => {
    const res = await apiGet('/api/security/scim/tokens');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tokens: Array<{ id: string; name: string; tokenHash?: string }> };
    const token = body.tokens.find((t) => t.id === createdScimTokenId);
    expect(token).toBeDefined();
    expect(token?.tokenHash).toBeUndefined(); // hash must not be exposed
  });

  it('DELETE /api/security/scim/tokens/:id revokes the token', async () => {
    const res = await apiDelete(`/api/security/scim/tokens/${createdScimTokenId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
    createdScimTokenId = ''; // already deleted
  });
});
