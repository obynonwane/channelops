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

const TEST_EMAIL = `vitest-onboarding-${Date.now()}@example.com`;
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
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Onboarding User' }),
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

describe('GET /api/onboarding/status', () => {
  it('returns 200 with checklist status for a fresh org', async () => {
    const res = await apiGet('/api/onboarding/status');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      orgSetupComplete: boolean;
      channelConnected: boolean;
      testSent: boolean;
      teammateInvited: boolean;
      complete: boolean;
    };
    expect(typeof body.orgSetupComplete).toBe('boolean');
    expect(typeof body.channelConnected).toBe('boolean');
    expect(typeof body.testSent).toBe('boolean');
    expect(typeof body.teammateInvited).toBe('boolean');
    expect(typeof body.complete).toBe('boolean');
    expect(body.channelConnected).toBe(false);
    expect(body.complete).toBe(false);
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/onboarding/status'));
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/onboarding/org-setup', () => {
  it('updates org name and marks setup complete', async () => {
    const res = await apiPatch('/api/onboarding/org-setup', {
      name: 'Test Org Name',
      displayName: 'Test Display',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; org: { name: string; displayName: string } };
    expect(body.ok).toBe(true);
    expect(body.org.name).toBe('Test Org Name');
    expect(body.org.displayName).toBe('Test Display');
  });

  it('returns orgSetupComplete: true after setup', async () => {
    const res = await apiGet('/api/onboarding/status');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { orgSetupComplete: boolean };
    expect(body.orgSetupComplete).toBe(true);
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPatch('/api/onboarding/org-setup', { displayName: 'No Name' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/onboarding/check-domain', () => {
  it('returns conflict: false for a personal email domain', async () => {
    const res = await apiGet('/api/onboarding/check-domain?email=user@gmail.com');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conflict: boolean };
    expect(body.conflict).toBe(false);
  });

  it('returns conflict: false for a unique business domain', async () => {
    const res = await apiGet('/api/onboarding/check-domain?email=admin@uniquedomain9999xyz.com');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conflict: boolean; domain?: string };
    expect(body.conflict).toBe(false);
    expect(body.domain).toBe('uniquedomain9999xyz.com');
  });
});
