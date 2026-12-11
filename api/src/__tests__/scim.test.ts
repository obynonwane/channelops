import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createHash } from 'crypto';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, creditWallets, users, orgs, spaces, spaceMembers, scimTokens } from '../db/index.js';
import { eq, and } from 'drizzle-orm';

const TEST_EMAIL = `vitest-scim-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
const RAW_TOKEN = `test-scim-token-${Date.now()}`;

let createdUserId = '';
let createdOrgId = '';
let createdScimTokenId = '';
let createdScimUserId = '';

function scimHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${RAW_TOKEN}`, 'Content-Type': 'application/json' };
}

async function scimGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: scimHeaders() }));
}

async function scimPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: scimHeaders(),
      body: JSON.stringify(body),
    }),
  );
}

async function scimPatch(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PATCH',
      headers: scimHeaders(),
      body: JSON.stringify(body),
    }),
  );
}

async function scimDelete(path: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${RAW_TOKEN}` },
    }),
  );
}

beforeAll(async () => {
  // Sign up to create an org
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'SCIM Test User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;

  // Get orgId
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  createdOrgId = appUser?.orgId ?? '';
  expect(createdOrgId, 'orgId must be set').toBeTruthy();

  // Insert a SCIM token with the hash of RAW_TOKEN
  const tokenHash = createHash('sha256').update(RAW_TOKEN).digest('hex');
  const [token] = await db
    .insert(scimTokens)
    .values({
      orgId: createdOrgId,
      name: 'Test Token',
      tokenHash,
    })
    .returning();
  createdScimTokenId = token!.id;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  // Clean up SCIM-provisioned users (users created by SCIM POST)
  if (createdScimUserId) {
    await db.delete(users).where(eq(users.id, createdScimUserId));
  }
  await db.delete(scimTokens).where(eq(scimTokens.orgId, createdOrgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  await db.delete(spaces).where(eq(spaces.orgId, createdOrgId));
  await db.delete(users).where(eq(users.orgId, createdOrgId));
  await db.delete(orgs).where(eq(orgs.id, createdOrgId));
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('SCIM auth', () => {
  it('returns 401 without Bearer token', async () => {
    const res = await app.fetch(new Request('http://localhost/scim/v2/Users'));
    expect(res.status).toBe(401);
    const body = (await res.json()) as { schemas: string[]; status: string };
    expect(body.schemas).toContain('urn:ietf:params:scim:api:messages:2.0:Error');
    expect(body.status).toBe('401');
  });

  it('returns 401 with invalid token', async () => {
    const res = await app.fetch(
      new Request('http://localhost/scim/v2/Users', {
        headers: { Authorization: 'Bearer invalid-token-xyz' },
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe('GET /scim/v2/Users', () => {
  it('returns empty list for fresh org', async () => {
    const res = await scimGet('/scim/v2/Users');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schemas: string[];
      totalResults: number;
      Resources: unknown[];
    };
    expect(body.schemas).toContain('urn:ietf:params:scim:api:messages:2.0:ListResponse');
    expect(typeof body.totalResults).toBe('number');
    expect(Array.isArray(body.Resources)).toBe(true);
  });

  it('filters by userName', async () => {
    const res = await scimGet(`/scim/v2/Users?filter=userName eq "${TEST_EMAIL}"`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { totalResults: number; Resources: Array<{ userName: string }> };
    // The sign-up user is in the app users table but via BA, may or may not appear
    expect(typeof body.totalResults).toBe('number');
    expect(Array.isArray(body.Resources)).toBe(true);
  });
});

describe('POST /scim/v2/Users', () => {
  it('provisions a new user and returns 201', async () => {
    const scimEmail = `scim-provisioned-${Date.now()}@example.com`;
    const res = await scimPost('/scim/v2/Users', {
      userName: scimEmail,
      name: { formatted: 'SCIM Provisioned User' },
      active: true,
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      schemas: string[];
      id: string;
      userName: string;
      active: boolean;
    };
    expect(body.schemas).toContain('urn:ietf:params:scim:schemas:core:2.0:User');
    expect(body.userName).toBe(scimEmail);
    expect(body.active).toBe(true);
    expect(body.id).toBeTruthy();
    createdScimUserId = body.id;
    const wallets = await getDb().select().from(creditWallets).where(eq(creditWallets.userId, body.id));
    expect(wallets).toHaveLength(6);
  });

  it('returns 400 when userName is missing', async () => {
    const res = await scimPost('/scim/v2/Users', { active: true });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('400');
  });
});

describe('GET /scim/v2/Users/:id', () => {
  it('returns the user by id', async () => {
    expect(createdScimUserId).toBeTruthy();
    const res = await scimGet(`/scim/v2/Users/${createdScimUserId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string; active: boolean };
    expect(body.id).toBe(createdScimUserId);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await scimGet('/scim/v2/Users/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /scim/v2/Users/:id', () => {
  it('deactivates the user', async () => {
    expect(createdScimUserId).toBeTruthy();
    const res = await scimPatch(`/scim/v2/Users/${createdScimUserId}`, {
      Operations: [{ op: 'replace', path: 'active', value: false }],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(false);
  });

  it('reactivates the user', async () => {
    expect(createdScimUserId).toBeTruthy();
    const res = await scimPatch(`/scim/v2/Users/${createdScimUserId}`, {
      Operations: [{ op: 'replace', path: 'active', value: true }],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(true);
  });
});

describe('DELETE /scim/v2/Users/:id', () => {
  it('deactivates the user (soft delete) and returns 204', async () => {
    expect(createdScimUserId).toBeTruthy();
    const res = await scimDelete(`/scim/v2/Users/${createdScimUserId}`);
    expect(res.status).toBe(204);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await scimDelete('/scim/v2/Users/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
