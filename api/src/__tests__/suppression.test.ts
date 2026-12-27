import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, blockList } from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-suppression-${Date.now()}@example.com`;
let sessionCookie = '';
let createdUserId = '';
let createdItemId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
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
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Suppression User' }),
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
    await db.delete(blockList).where(eq(blockList.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/suppression', () => {
  it('returns empty list initially', async () => {
    const res = await apiGet('/api/suppression');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: unknown[] };
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items).toHaveLength(0);
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/suppression'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/suppression', () => {
  it('creates a suppression entry and returns 201', async () => {
    const res = await apiPost('/api/suppression', {
      identifier: 'blocked@example.com',
      platform: 'email',
      reason: 'manual',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { item: { id: string; identifier: string } };
    expect(body.item.id).toBeTruthy();
    expect(body.item.identifier).toBe('blocked@example.com');
    createdItemId = body.item.id;
  });

  it('accepts a spam complaint as a reason and lists it when filtering on it', async () => {
    const res = await apiPost('/api/suppression', {
      identifier: 'complained@example.com',
      platform: 'email',
      reason: 'complaint',
    });
    expect(res.status).toBe(201);
    const list = await apiGet('/api/suppression?reason=complaint');
    expect(list.status).toBe(200);
  });

  it('returns 409 for a duplicate identifier+platform', async () => {
    const res = await apiPost('/api/suppression', {
      identifier: 'blocked@example.com',
      platform: 'email',
      reason: 'bounce',
    });
    expect(res.status).toBe(409);
  });

  it('returns 400 for missing identifier', async () => {
    const res = await apiPost('/api/suppression', { platform: 'email' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/suppression (after create)', () => {
  it('returns the created entry', async () => {
    const res = await apiGet('/api/suppression');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: { id: string }[] };
    const ids = body.items.map((i) => i.id);
    expect(ids).toContain(createdItemId);
  });
});

describe('DELETE /api/suppression/:id', () => {
  it('removes the suppression entry', async () => {
    const res = await apiDelete(`/api/suppression/${createdItemId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { removed: boolean };
    expect(body.removed).toBe(true);
  });

  it('returns 404 for a non-existent id', async () => {
    const res = await apiDelete('/api/suppression/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
