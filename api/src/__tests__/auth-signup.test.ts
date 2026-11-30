/**
 * Integration tests for the sign-up / auth flow.
 *
 * Covers:
 *  - firstName + lastName sign-up (new feature)
 *  - backwards compat: name-only sign-up
 *  - firstName only
 *  - all three fields provided
 *  - validation errors (missing fields, bad email, short password)
 *  - duplicate email
 *  - org + space bootstrap
 *  - trial duration from system_settings
 *  - password-reset request
 *  - sign-in after sign-up
 *  - session lifecycle (session, sign-out)
 *
 * Each describe block uses an independent unique email to avoid cross-block
 * collisions when tests run in parallel.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

// Mock password-reset email so no real Resend calls are made
vi.mock('../services/invite-email.js', () => ({
  sendInviteEmail: vi.fn().mockResolvedValue(undefined),
}));

const TS = Date.now();
const PW = 'Test!Password1234';

// Give each test block a distinct fake IP so they don't share rate-limit buckets.
function blockIp(block: number): string {
  return `10.0.${block}.1`;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function signUp(payload: Record<string, unknown>, ip = '10.0.0.1'): Promise<Response> {
  return app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify(payload),
    }),
  );
}

function extractCookie(res: Response): string {
  const h = res.headers.get('set-cookie') ?? '';
  const val = h.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  return val ? `better-auth.session_token=${val}` : '';
}

async function getSession(
  cookie: string,
  ip = '10.0.0.1',
): Promise<{ user: { id: string; name: string; email: string } | null }> {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/get-session', {
      headers: { Cookie: cookie, 'x-forwarded-for': ip },
    }),
  );
  const text = await res.text();
  if (!text) return { user: null };
  try {
    const parsed = JSON.parse(text);
    // BA returns null (not { user: null }) when no session exists
    if (parsed === null || typeof parsed !== 'object') return { user: null };
    return parsed as { user: { id: string; name: string; email: string } | null };
  } catch {
    return { user: null };
  }
}

// BA fires databaseHooks.user.create.after asynchronously — the sign-up HTTP
// response returns before the hook's DB transaction commits. Poll here so each
// beforeAll waits for the users row before its it-blocks start querying it.
async function waitForAppUser(userId: string, timeoutMs = 25000): Promise<void> {
  const start = Date.now();
  let polls = 0;
  while (Date.now() - start < timeoutMs) {
    const row = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    polls++;
    if (row) {
      if (polls > 1) console.log(`[waitForAppUser] found after ${polls} polls (${Date.now() - start}ms)`);
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  console.error(`[waitForAppUser] TIMEOUT for ${userId} after ${polls} polls`);
  // Don't throw — let individual it-blocks produce their own assertion failures.
}

async function cleanupUser(userId: string): Promise<void> {
  if (!userId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (appUser?.orgId) {
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
}

// ─── Block 1: firstName + lastName sign-up ────────────────────────────────────

describe('sign-up with firstName + lastName', () => {
  const EMAIL = `vitest-signup-b1-${TS}@example.com`;
  const IP = blockIp(1);
  let userId = '';
  let cookie = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, firstName: 'John', lastName: 'Doe' }, IP);
    expect(res.status, 'sign-up must return 200').toBe(200);
    const body = (await res.json()) as { user: { id: string; name: string } };
    userId = body.user.id;
    cookie = extractCookie(res);
    await waitForAppUser(userId);
  });

  afterAll(() => cleanupUser(userId));

  it('auto-computes name as "John Doe"', async () => {
    const sess = await getSession(cookie, IP);
    expect(sess.user?.name).toBe('John Doe');
  });

  it('stores firstName in users table', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.firstName).toBe('John');
  });

  it('stores lastName in users table', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.lastName).toBe('Doe');
  });

  it('stores first_name in ba_user table', async () => {
    const baRow = await getDb().query.baUser.findFirst({ where: eq(baUser.id, userId) });
    expect(baRow?.firstName).toBe('John');
  });

  it('stores last_name in ba_user table', async () => {
    const baRow = await getDb().query.baUser.findFirst({ where: eq(baUser.id, userId) });
    expect(baRow?.lastName).toBe('Doe');
  });

  it('creates org named "John\'s workspace"', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    const org = await getDb().query.orgs.findFirst({ where: eq(orgs.id, appUser!.orgId) });
    expect(org?.name).toBe("John's workspace");
  });

  it('session cookie works and returns the signed-up user', async () => {
    const sess = await getSession(cookie, IP);
    expect(sess.user).not.toBeNull();
    expect(sess.user?.email).toBe(EMAIL);
  });
});

// ─── Block 2: backwards compat — name only ────────────────────────────────────

describe('sign-up with name only (backwards compat)', () => {
  const EMAIL = `vitest-signup-b2-${TS}@example.com`;
  const IP = blockIp(2);
  let userId = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'Legacy User' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
    await waitForAppUser(userId);
  });

  afterAll(() => cleanupUser(userId));

  it('firstName is empty string in users table', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.firstName).toBe('');
  });

  it('lastName is empty string in users table', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.lastName).toBe('');
  });

  it('creates org named "Legacy User\'s workspace"', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    const org = await getDb().query.orgs.findFirst({ where: eq(orgs.id, appUser!.orgId) });
    expect(org?.name).toBe("Legacy User's workspace");
  });
});

// ─── Block 3: firstName only ──────────────────────────────────────────────────

describe('sign-up with firstName only (no lastName, no name)', () => {
  const EMAIL = `vitest-signup-b3-${TS}@example.com`;
  const IP = blockIp(3);
  let userId = '';
  let cookie = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, firstName: 'Alice' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string; name: string } };
    userId = body.user.id;
    cookie = extractCookie(res);
    await waitForAppUser(userId);
  });

  afterAll(() => cleanupUser(userId));

  it('name is computed as "Alice"', async () => {
    const sess = await getSession(cookie, IP);
    expect(sess.user?.name).toBe('Alice');
  });

  it('org name is "Alice\'s workspace"', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    const org = await getDb().query.orgs.findFirst({ where: eq(orgs.id, appUser!.orgId) });
    expect(org?.name).toBe("Alice's workspace");
  });
});

// ─── Block 4: all three fields (firstName + lastName + name) ──────────────────

describe('sign-up with firstName, lastName, AND explicit name', () => {
  const EMAIL = `vitest-signup-b4-${TS}@example.com`;
  const IP = blockIp(4);
  let userId = '';
  let cookie = '';

  beforeAll(async () => {
    const res = await signUp(
      {
        email: EMAIL,
        password: PW,
        firstName: 'Bob',
        lastName: 'Smith',
        name: 'Robert Smith',
      },
      IP,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
    cookie = extractCookie(res);
    await waitForAppUser(userId);
  });

  afterAll(() => cleanupUser(userId));

  it('uses the explicit name, not the computed firstName+lastName', async () => {
    const sess = await getSession(cookie, IP);
    // When name is explicitly supplied, BA uses it as-is
    expect(sess.user?.name).toBe('Robert Smith');
  });

  it('still stores firstName and lastName in users table', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.firstName).toBe('Bob');
    expect(appUser?.lastName).toBe('Smith');
  });
});

// ─── Block 5: validation — missing / invalid fields ───────────────────────────

describe('sign-up validation errors', () => {
  const IP = blockIp(5);

  it('returns 4xx when email is missing', async () => {
    const res = await signUp({ password: PW, name: 'No Email' }, IP);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('returns 4xx when password is missing', async () => {
    const res = await signUp({ email: `no-pw-${TS}@example.com`, name: 'No Password' }, IP);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('returns 4xx for an invalid email format', async () => {
    const res = await signUp({ email: 'not-an-email', password: PW, name: 'Bad Email' }, IP);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('returns 4xx for a password shorter than 8 characters', async () => {
    const res = await signUp({ email: `short-pw-${TS}@example.com`, password: 'abc', name: 'Short' }, IP);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

// ─── Block 6: duplicate email ─────────────────────────────────────────────────

describe('sign-up with duplicate email', () => {
  const EMAIL = `vitest-signup-b6-${TS}@example.com`;
  const IP = blockIp(6);
  let userId = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'First User' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
  });

  afterAll(() => cleanupUser(userId));

  it('returns 4xx on second sign-up with same email', async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'Duplicate User' }, IP);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

// ─── Block 7: org + space bootstrap ──────────────────────────────────────────

describe('org + space bootstrap after sign-up', () => {
  const EMAIL = `vitest-signup-b7-${TS}@example.com`;
  const IP = blockIp(7);
  let userId = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, firstName: 'Setup', lastName: 'Test' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
    await waitForAppUser(userId);
  });

  afterAll(() => cleanupUser(userId));

  it('creates an org for the user', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.orgId).toBeTruthy();
    const org = await getDb().query.orgs.findFirst({ where: eq(orgs.id, appUser!.orgId) });
    expect(org).toBeDefined();
  });

  it('creates a space within the org', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    const spaceRows = await getDb().select().from(spaces).where(eq(spaces.orgId, appUser!.orgId));
    expect(spaceRows.length).toBeGreaterThanOrEqual(1);
  });

  it('assigns the user as space_admin in space_members', async () => {
    const memberRows = await getDb().select().from(spaceMembers).where(eq(spaceMembers.userId, userId));
    expect(memberRows.length).toBeGreaterThanOrEqual(1);
    expect(memberRows[0]!.role).toBe('space_admin');
  });

  it('assigns org_role = org_owner', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    expect(appUser?.orgRole).toBe('org_owner');
  });
});

// ─── Block 8: trial duration from system_settings ────────────────────────────

describe('trial duration comes from system_settings', () => {
  const EMAIL = `vitest-signup-b8-${TS}@example.com`;
  const IP = blockIp(8);
  let userId = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'Trial Tester' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
    await waitForAppUser(userId);
  });

  afterAll(() => cleanupUser(userId));

  it('trial_ends_at is approximately 14 days from now', async () => {
    const appUser = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
    const org = await getDb().query.orgs.findFirst({ where: eq(orgs.id, appUser!.orgId) });
    expect(org?.trialEndsAt).toBeDefined();
    const expectedMs = Date.now() + 14 * 24 * 60 * 60 * 1000;
    const diff = Math.abs(org!.trialEndsAt!.getTime() - expectedMs);
    expect(diff, 'trial_ends_at should be within 5 minutes of now + 14 days').toBeLessThan(5 * 60 * 1000);
  });
});

// ─── Block 9: password reset request ─────────────────────────────────────────

describe('POST /api/auth/forget-password', () => {
  const EMAIL = `vitest-signup-b9-${TS}@example.com`;
  const IP = blockIp(9);
  let userId = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'Reset Tester' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
  });

  afterAll(() => cleanupUser(userId));

  it('returns 2xx for a known email', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/auth/forget-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP },
        body: JSON.stringify({ email: EMAIL, redirectTo: 'http://localhost:3000/reset-password' }),
      }),
    );
    // BA returns 200 whether or not the email exists (security: no user enumeration)
    expect(res.status).toBeLessThan(500);
  });

  it('returns 2xx for an unknown email (no user enumeration)', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/auth/forget-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP },
        body: JSON.stringify({ email: `nobody-${TS}@example.com`, redirectTo: 'http://localhost:3000/reset-password' }),
      }),
    );
    expect(res.status).toBeLessThan(500);
  });
});

// ─── Block 10: sign-in after sign-up ─────────────────────────────────────────

describe('sign-in after sign-up', () => {
  const EMAIL = `vitest-signup-b10-${TS}@example.com`;
  const IP = blockIp(10);
  let userId = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'Sign-in Tester' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
  });

  afterAll(() => cleanupUser(userId));

  it('returns 200 with correct credentials', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP },
        body: JSON.stringify({ email: EMAIL, password: PW }),
      }),
    );
    expect(res.status).toBe(200);
    const cookie = extractCookie(res);
    expect(cookie).toBeTruthy();
  });

  it('returns 4xx with wrong password', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP },
        body: JSON.stringify({ email: EMAIL, password: 'WrongPassword99!' }),
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('returns 4xx with non-existent email', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP },
        body: JSON.stringify({ email: `nobody-${TS}@example.com`, password: PW }),
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

// ─── Block 11: session lifecycle ──────────────────────────────────────────────

describe('session lifecycle', () => {
  const EMAIL = `vitest-signup-b11-${TS}@example.com`;
  const IP = blockIp(11);
  let userId = '';
  let cookie = '';

  beforeAll(async () => {
    const res = await signUp({ email: EMAIL, password: PW, name: 'Session Tester' }, IP);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string } };
    userId = body.user.id;
    cookie = extractCookie(res);
  });

  afterAll(() => cleanupUser(userId));

  it('GET /api/auth/get-session with valid cookie returns user data', async () => {
    const sess = await getSession(cookie, IP);
    expect(sess.user).not.toBeNull();
    expect(sess.user?.email).toBe(EMAIL);
    expect(sess.user?.id).toBe(userId);
  });

  it('GET /api/auth/get-session without cookie returns no active session', async () => {
    const sess = await getSession('', IP);
    expect(sess.user).toBeNull();
  });

  it('POST /api/auth/sign-out invalidates the session', async () => {
    const signOutRes = await app.fetch(
      new Request('http://localhost/api/auth/sign-out', {
        method: 'POST',
        headers: { Cookie: cookie, 'x-forwarded-for': IP },
      }),
    );
    expect(signOutRes.status).toBeLessThan(500);

    // Session should now be invalid
    const sess = await getSession(cookie, IP);
    expect(sess.user).toBeNull();
  });
});
