import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, auditLog } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-audit-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Audit User' }),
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
    await db.delete(auditLog).where(eq(auditLog.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/audit', () => {
  it('returns 200 with entries array and pagination fields', async () => {
    const res = await apiGet('/api/audit');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { entries: unknown[]; limit: number; offset: number };
    expect(Array.isArray(body.entries)).toBe(true);
    expect(typeof body.limit).toBe('number');
    expect(typeof body.offset).toBe('number');
  });

  it('accepts limit and offset query params', async () => {
    const res = await apiGet('/api/audit?limit=10&offset=0');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { entries: unknown[]; limit: number; offset: number };
    expect(body.limit).toBe(10);
    expect(body.offset).toBe(0);
  });

  it('clamps limit to maximum 200', async () => {
    const res = await apiGet('/api/audit?limit=9999');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { entries: unknown[]; limit: number };
    expect(body.limit).toBe(200);
  });

  it('accepts date range filters', async () => {
    const from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const to = new Date().toISOString();
    const res = await apiGet(`/api/audit?from=${from}&to=${to}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { entries: unknown[] };
    expect(Array.isArray(body.entries)).toBe(true);
  });

  it('accepts a search query param', async () => {
    const res = await apiGet('/api/audit?search=announcement');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { entries: unknown[] };
    expect(Array.isArray(body.entries)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/audit'));
    expect(res.status).toBe(401);
  });
});
