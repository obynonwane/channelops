import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, apiKeys } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-apikeys-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdKeyId = '';
let createdKeyRaw = '';

async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest API Keys User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;

  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(apiKeys).where(eq(apiKeys.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/api-keys (empty)', () => {
  it('returns an empty list for a new org', async () => {
    const res = await apiGet('/api/api-keys');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { keys: unknown[] };
    expect(Array.isArray(body.keys)).toBe(true);
  });
});

describe('POST /api/api-keys', () => {
  it('creates a key and returns 201 with the raw key', async () => {
    const res = await apiPost('/api/api-keys', {
      name: 'CI Deploy Key',
      scopes: ['announcements:read', 'announcements:write'],
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      key: string;
      id: string;
      name: string;
      scopes: string[];
      keyPreview: string;
      createdAt: string;
    };

    expect(body.key).toMatch(/^co_[0-9a-f]{64}$/);
    expect(body.id).toBeTruthy();
    expect(body.name).toBe('CI Deploy Key');
    expect(body.scopes).toEqual(['announcements:read', 'announcements:write']);
    expect(body.keyPreview).toBe(`...${body.key.slice(-4)}`);
    expect(body.createdAt).toBeTruthy();

    createdKeyId = body.id;
    createdKeyRaw = body.key;
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'No auth key', scopes: ['read'] }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 when name is missing', async () => {
    const res = await apiPost('/api/api-keys', { scopes: ['read'] });
    expect(res.status).toBe(400);
  });

  it('returns 400 when scopes is empty', async () => {
    const res = await apiPost('/api/api-keys', { name: 'No Scopes', scopes: [] });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/api-keys (after create)', () => {
  it('lists the created key without exposing the raw key', async () => {
    const res = await apiGet('/api/api-keys');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { keys: Record<string, unknown>[] };

    const found = body.keys.find((k) => k['id'] === createdKeyId);
    expect(found).toBeTruthy();
    expect(found!['name']).toBe('CI Deploy Key');
    expect(found!['keyPreview']).toBe(`...${createdKeyRaw.slice(-4)}`);
    // raw key must NOT be in the list response
    expect('key' in found!).toBe(false);
  });
});

describe('DELETE /api/api-keys/:id', () => {
  it('deletes the key and returns ok', async () => {
    const res = await apiDelete(`/api/api-keys/${createdKeyId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('key is no longer in the list after deletion', async () => {
    const res = await apiGet('/api/api-keys');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { keys: { id: string }[] };
    const ids = body.keys.map((k) => k.id);
    expect(ids).not.toContain(createdKeyId);
  });

  it('returns 404 for a non-existent id', async () => {
    const res = await apiDelete('/api/api-keys/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
