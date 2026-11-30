// BYOK_ENCRYPTION_KEY must be set before any imports that might trigger encryption init
vi.stubEnv('BYOK_ENCRYPTION_KEY', 'aaaabbbbccccddddaaaabbbbccccdddd');

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, orgByokCredentials } from '../db/index.js';
import { eq, and } from 'drizzle-orm';

const TEST_EMAIL = `vitest-byok-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdOrgId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest BYOK User' }),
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
  if (createdOrgId) {
    await db.delete(orgByokCredentials).where(eq(orgByokCredentials.orgId, createdOrgId));
  }
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/settings/byok', () => {
  it('returns empty credentials list initially', async () => {
    const res = await apiGet('/api/settings/byok');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { credentials: unknown[] };
    expect(Array.isArray(body.credentials)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/settings/byok'));
    expect(res.status).toBe(401);
  });
});

describe('PUT /api/settings/byok/:provider', () => {
  it('stores a slack credential (verified immediately, no external call)', async () => {
    const res = await apiPut('/api/settings/byok/slack', { key: 'xoxb-test-token-12345' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      credential: { id: string; provider: string; keyHint: string; verified: boolean };
    };
    expect(body.credential.provider).toBe('slack');
    expect(body.credential.verified).toBe(true);
    expect(typeof body.credential.keyHint).toBe('string');
    expect(body.credential.keyHint.length).toBeGreaterThan(0);
  });

  it('returns 400 for unknown provider', async () => {
    const res = await apiPut('/api/settings/byok/unknown-provider', { key: 'some-key' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Unknown provider');
  });

  it('returns 400 for missing key', async () => {
    const res = await apiPut('/api/settings/byok/slack', {});
    expect(res.status).toBe(400);
  });

  it('stores an anthropic credential (mocked verification)', async () => {
    // Mock fetch to simulate Anthropic API returning ok
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    const res = await apiPut('/api/settings/byok/anthropic', { key: 'sk-ant-test-key-12345678' });
    // Restore after the test
    vi.restoreAllMocks();

    expect(res.status).toBe(200);
    const body = (await res.json()) as { credential: { provider: string; verified: boolean } };
    expect(body.credential.provider).toBe('anthropic');
    expect(body.credential.verified).toBe(true);
  });

  it('stores a resend credential with failed verification (mocked)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const res = await apiPut('/api/settings/byok/resend', { key: 're_test_123456789' });
    vi.restoreAllMocks();

    expect(res.status).toBe(200);
    const body = (await res.json()) as { credential: { provider: string; verified: boolean } };
    expect(body.credential.provider).toBe('resend');
    expect(body.credential.verified).toBe(false);
  });
});

describe('GET /api/settings/byok (after creating credentials)', () => {
  it('lists stored credentials without exposing encrypted keys', async () => {
    const res = await apiGet('/api/settings/byok');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { credentials: { provider: string; keyHint: string; encryptedKey?: unknown }[] };
    expect(Array.isArray(body.credentials)).toBe(true);
    // Should have at least the slack credential we added
    const slackCred = body.credentials.find((c) => c.provider === 'slack');
    expect(slackCred).toBeDefined();
    // encryptedKey must NOT be in the response
    expect(slackCred?.encryptedKey).toBeUndefined();
  });
});

describe('DELETE /api/settings/byok/:provider', () => {
  it('removes the slack credential', async () => {
    const res = await apiDelete('/api/settings/byok/slack');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns ok:true even for a non-existent provider (idempotent delete)', async () => {
    const res = await apiDelete('/api/settings/byok/slack');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('removes remaining credentials', async () => {
    await apiDelete('/api/settings/byok/anthropic');
    await apiDelete('/api/settings/byok/resend');

    const res = await apiGet('/api/settings/byok');
    const body = (await res.json()) as { credentials: unknown[] };
    const remaining = (body.credentials as { provider: string }[]).filter((c) =>
      ['slack', 'anthropic', 'resend'].includes(c.provider),
    );
    expect(remaining).toHaveLength(0);
  });
});
