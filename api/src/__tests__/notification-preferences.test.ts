import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, notificationPreferences } from '../db/index.js';
import { eq, and } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-notifpref-${Date.now()}@example.com`;
let sessionCookie = '';
let createdUserId = '';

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
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Notif User' }),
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
    await db
      .delete(notificationPreferences)
      .where(and(eq(notificationPreferences.userId, createdUserId), eq(notificationPreferences.orgId, appUser.orgId)));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/notification-preferences', () => {
  it('returns 200 with default preferences', async () => {
    const res = await apiGet('/api/notification-preferences');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      preferences: { emailOn: string[]; slackOn: string[] };
      validEvents: string[];
    };
    expect(body.preferences).toBeDefined();
    expect(Array.isArray(body.preferences.emailOn)).toBe(true);
    expect(Array.isArray(body.preferences.slackOn)).toBe(true);
    expect(Array.isArray(body.validEvents)).toBe(true);
    expect(body.validEvents.length).toBeGreaterThan(0);
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/notification-preferences'));
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/notification-preferences', () => {
  it('creates/updates preferences and returns them', async () => {
    const res = await apiPatch('/api/notification-preferences', {
      emailOn: ['send_failed'],
      slackOn: ['approval_pending'],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { preferences: { emailOn: string[]; slackOn: string[] } };
    expect(body.preferences.emailOn).toContain('send_failed');
    expect(body.preferences.slackOn).toContain('approval_pending');
  });

  it('updates again (upsert behavior)', async () => {
    const res = await apiPatch('/api/notification-preferences', {
      emailOn: ['send_succeeded', 'send_failed'],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { preferences: { emailOn: string[] } };
    expect(body.preferences.emailOn).toContain('send_succeeded');
  });

  it('returns 400 for invalid event name', async () => {
    const res = await apiPatch('/api/notification-preferences', {
      emailOn: ['not_a_valid_event'],
    });
    expect(res.status).toBe(400);
  });
});
