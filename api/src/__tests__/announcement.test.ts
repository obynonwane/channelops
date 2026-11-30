/**
 * Announcement CRUD integration tests — exercises the HTTP layer via app.fetch().
 *
 * Requires a live DATABASE_URL.
 * Creates a throwaway user/org/space in beforeAll and cleans everything up in afterAll.
 *
 * Run with:
 *   npm test -- announcement
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, announcements, auditLog } from '../db/index.js';
import { eq } from 'drizzle-orm';

// BullMQ queues must be mocked so no Redis connection is needed when the
// announcement routes call dispatchAnnouncement.
// Note: vi.mock is hoisted to the top of the file by Vitest, so the factory
// cannot reference variables defined in this module scope. Use vi.fn() inline.
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-ann-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';

let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';
let createdAnnouncementId = '';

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

async function apiPatch(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

beforeAll(async () => {
  // Sign up a fresh user
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Ann User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed in beforeAll').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string }; token?: string };
  createdUserId = signUpBody.user.id;

  // BA uses signed cookies — extract the actual cookie value from Set-Cookie.
  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  // Fetch the space that was bootstrapped by the sign-up hook.
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser.orgId) });
    createdSpaceId = space?.id ?? '';
  }
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    const userSpaces = await db.query.spaces.findMany({ where: eq(spaces.orgId, appUser.orgId) });
    for (const s of userSpaces) {
      await db.delete(announcements).where(eq(announcements.spaceId, s.id));
      await db.delete(auditLog).where(eq(auditLog.spaceId, s.id));
    }
    await db.delete(auditLog).where(eq(auditLog.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('POST /api/announcements', () => {
  it('creates a draft announcement and returns 201', async () => {
    expect(createdSpaceId, 'spaceId must be set from beforeAll').toBeTruthy();

    const res = await apiPost('/api/announcements', {
      spaceId: createdSpaceId,
      title: 'Vitest Announcement',
      source: 'Hello from the test suite.',
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { announcement: { id: string; status: string } };
    expect(body.announcement.id).toBeTruthy();
    expect(body.announcement.status).toBe('draft');
    createdAnnouncementId = body.announcement.id;
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spaceId: createdSpaceId, title: 'No auth', source: 'test' }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe('GET /api/announcements', () => {
  it('returns a list including the created announcement', async () => {
    const res = await apiGet('/api/announcements');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { announcements: { id: string }[] };
    const ids = body.announcements.map((a) => a.id);
    expect(ids).toContain(createdAnnouncementId);
  });
});

describe('GET /api/announcements/:id', () => {
  it('returns the announcement by id', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { announcement: { id: string; title: string } };
    expect(body.announcement.id).toBe(createdAnnouncementId);
    expect(body.announcement.title).toBe('Vitest Announcement');
  });

  it('returns 404 for a non-existent id', async () => {
    const res = await apiGet('/api/announcements/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/announcements/:id', () => {
  it('updates the announcement source', async () => {
    const res = await apiPatch(`/api/announcements/${createdAnnouncementId}`, {
      source: 'Updated by test suite.',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { announcement: { source: string } };
    expect(body.announcement.source).toBe('Updated by test suite.');
  });
});
