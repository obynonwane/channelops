/**
 * Better Auth integration tests — sign-up and sign-in via HTTP.
 *
 * Requires a live DATABASE_URL (runs against the real Supabase DB).
 * Cleans up created rows in afterAll.
 *
 * Run with:
 *   npm test -- auth
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-auth-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';

async function post(path: string, body: unknown, cookie?: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function get(path: string, cookie?: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
      },
    }),
  );
}

let createdUserId: string | null = null;

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  // Delete in reverse FK order
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  const userRow = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (userRow?.orgId) {
    await db.delete(spaces).where(eq(spaces.orgId, userRow.orgId));
    await db.delete(users).where(eq(users.orgId, userRow.orgId));
    await db.delete(orgs).where(eq(orgs.id, userRow.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('POST /api/auth/sign-up/email', () => {
  it('creates a new user and returns 200', async () => {
    const res = await post('/api/auth/sign-up/email', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      name: 'Vitest User',
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { user?: { id: string }; token?: string };
    expect(body.user?.id).toBeTruthy();
    createdUserId = body.user?.id ?? null;
  });

  it('creates the baUser row in DB', async () => {
    if (!createdUserId) return;
    const db = getDb();
    const row = await db.query.baUser.findFirst({ where: eq(baUser.id, createdUserId) });
    expect(row).toBeDefined();
    expect(row?.email).toBe(TEST_EMAIL);
  });

  it('bootstraps org + space via the databaseHook', async () => {
    if (!createdUserId) return;
    const db = getDb();
    const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
    expect(appUser?.orgId).toBeTruthy();

    const space = await db.query.spaces.findFirst({
      where: eq(spaces.orgId, appUser!.orgId!),
    });
    expect(space).toBeDefined();
  });

  it('returns 422 for duplicate email', async () => {
    const res = await post('/api/auth/sign-up/email', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      name: 'Duplicate',
    });
    expect(res.status).toBe(422);
  });
});

describe('POST /api/auth/sign-in/email', () => {
  it('returns 200 with a session token for valid credentials', async () => {
    const res = await post('/api/auth/sign-in/email', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { token?: string };
    expect(body.token).toBeTruthy();
  });

  it('returns 422 for wrong password', async () => {
    const res = await post('/api/auth/sign-in/email', {
      email: TEST_EMAIL,
      password: 'wrong-password',
    });
    expect(res.status).toBe(422);
  });

  it('returns 422 for unknown email', async () => {
    const res = await post('/api/auth/sign-in/email', {
      email: 'nobody@example.com',
      password: TEST_PASSWORD,
    });
    expect(res.status).toBe(422);
  });
});

describe('GET /api/auth/get-session', () => {
  it('returns null session when no cookie present', async () => {
    const res = await get('/api/auth/get-session');
    expect(res.status).toBe(200);
    const body = await res.json() as { session: unknown };
    expect(body.session).toBeNull();
  });

  it('returns an active session when valid token cookie is provided', async () => {
    // Sign in to get a token
    const signInRes = await post('/api/auth/sign-in/email', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });
    const { token } = await signInRes.json() as { token: string };

    const res = await get('/api/auth/get-session', `better-auth.session_token=${token}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { session: { userId: string } | null };
    expect(body.session?.userId).toBe(createdUserId);
  });
});
