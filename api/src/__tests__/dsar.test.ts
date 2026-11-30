import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, dsarRequests } from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-dsar-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdRequestId = '';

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

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest DSAR User' }),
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
    await db.delete(dsarRequests).where(eq(dsarRequests.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/dsar', () => {
  it('returns 200 with empty array initially', async () => {
    const res = await apiGet('/api/dsar');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(0);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/dsar'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/dsar/export', () => {
  it('creates an export request and returns 201', async () => {
    const res = await apiPost('/api/dsar/export', { subjectEmail: 'subject@example.com' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { requestId: string; estimatedMinutes: number; ready: boolean };
    expect(body.requestId).toBeTruthy();
    expect(body.ready).toBe(true);
    createdRequestId = body.requestId;
  });

  it('returns 400 for invalid email', async () => {
    const res = await apiPost('/api/dsar/export', { subjectEmail: 'not-an-email' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing subjectEmail', async () => {
    const res = await apiPost('/api/dsar/export', {});
    expect(res.status).toBe(400);
  });
});

describe('GET /api/dsar (after export)', () => {
  it('returns at least 1 request', async () => {
    const res = await apiGet('/api/dsar');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string }[] };
    expect(body.data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('GET /api/dsar/:id/download', () => {
  it('returns a redirect or inline data for a completed request', async () => {
    // The route uses c.redirect() which may resolve to 2xx or 3xx depending on Hono version
    const res = await app.fetch(
      new Request(`http://localhost/api/dsar/${createdRequestId}/download`, {
        headers: { Cookie: sessionCookie },
      }),
    );
    // Export is processed inline and completed immediately → redirect or 200
    expect([200, 301, 302, 307, 308]).toContain(res.status);
  });

  it('returns 404 for non-existent request id', async () => {
    const res = await apiGet('/api/dsar/00000000-0000-0000-0000-000000000000/download');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/dsar/delete', () => {
  it('processes a deletion request and returns 201', async () => {
    const res = await apiPost('/api/dsar/delete', {
      subjectEmail: 'delete-subject@example.com',
      reason: 'User requested deletion',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { requestId: string; completed: boolean };
    expect(body.requestId).toBeTruthy();
    expect(body.completed).toBe(true);
  });

  it('returns 400 for missing reason', async () => {
    const res = await apiPost('/api/dsar/delete', { subjectEmail: 'x@example.com' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid email', async () => {
    const res = await apiPost('/api/dsar/delete', { subjectEmail: 'bad', reason: 'test' });
    expect(res.status).toBe(400);
  });
});
