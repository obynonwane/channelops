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

const TEST_EMAIL = `vitest-search-${Date.now()}@example.com`;
let sessionCookie = '';
let createdUserId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Search User' }),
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
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/search', () => {
  it('returns 200 with empty results for a fresh org', async () => {
    const res = await apiGet('/api/search?q=testquery');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      announcements: unknown[];
      partners: unknown[];
      channels: unknown[];
      conversations: unknown[];
    };
    expect(Array.isArray(body.announcements)).toBe(true);
    expect(Array.isArray(body.partners)).toBe(true);
    expect(Array.isArray(body.channels)).toBe(true);
    expect(Array.isArray(body.conversations)).toBe(true);
  });

  it('returns 400 when q param is missing', async () => {
    const res = await apiGet('/api/search');
    expect(res.status).toBe(400);
  });

  it('returns 400 when q param is empty', async () => {
    const res = await apiGet('/api/search?q=');
    expect(res.status).toBe(400);
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/search?q=test'));
    expect(res.status).toBe(401);
  });
});
