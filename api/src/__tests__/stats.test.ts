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

const TEST_EMAIL = `vitest-stats-${Date.now()}@example.com`;
let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Stats User' }),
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
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/stats', () => {
  it('returns 200 with zero counts for a fresh org', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/stats', {
        headers: { Cookie: sessionCookie },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      announcementsSent: number;
      channelsConnected: number;
      activeReminders: number;
    };
    expect(typeof body.announcementsSent).toBe('number');
    expect(typeof body.channelsConnected).toBe('number');
    expect(typeof body.activeReminders).toBe('number');
    expect(body.announcementsSent).toBe(0);
    expect(body.activeReminders).toBe(0);
  });

  it('filters by spaceId when provided', async () => {
    if (!createdSpaceId) return;
    const res = await app.fetch(
      new Request(`http://localhost/api/stats?spaceId=${createdSpaceId}`, {
        headers: { Cookie: sessionCookie },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { announcementsSent: number };
    expect(typeof body.announcementsSent).toBe('number');
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/stats'));
    expect(res.status).toBe(401);
  });
});
