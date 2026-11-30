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

const TEST_EMAIL = `vitest-estop-${Date.now()}@example.com`;
let sessionCookie = '';
let createdUserId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

async function apiPost(path: string, body: unknown = {}): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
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
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Estop User' }),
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
  // Reset emergency stop before cleanup
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.update(orgs).set({ emergencyStopActive: false }).where(eq(orgs.id, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/emergency-stop', () => {
  it('returns active: false for a fresh org', async () => {
    const res = await apiGet('/api/emergency-stop');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean; activatedAt: string | null };
    expect(body.active).toBe(false);
    expect(body.activatedAt).toBeNull();
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/emergency-stop'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/emergency-stop/activate', () => {
  it('activates the emergency stop', async () => {
    const res = await apiPost('/api/emergency-stop/activate');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(true);
  });

  it('GET now returns active: true', async () => {
    const res = await apiGet('/api/emergency-stop');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(true);
  });
});

describe('POST /api/emergency-stop/deactivate', () => {
  it('deactivates the emergency stop', async () => {
    const res = await apiPost('/api/emergency-stop/deactivate');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(false);
  });

  it('GET now returns active: false again', async () => {
    const res = await apiGet('/api/emergency-stop');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(false);
  });
});
