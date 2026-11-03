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

const TEST_EMAIL = `vitest-export-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}
async function apiPost(path: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { Cookie: sessionCookie },
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Export User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = await signUpRes.json() as { user: { id: string } };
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

describe('GET /api/export', () => {
  it('returns 200 with metadata about the export', async () => {
    const res = await apiGet('/api/export');
    expect(res.status).toBe(200);
    const body = await res.json() as { exports: unknown[]; includedData: string[]; format: string; note: string };
    expect(Array.isArray(body.exports)).toBe(true);
    expect(Array.isArray(body.includedData)).toBe(true);
    expect(body.includedData.length).toBeGreaterThan(0);
    expect(typeof body.format).toBe('string');
    expect(body.format).toContain('zip');
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/export'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/export', () => {
  it('generates a ZIP file and returns 200 with correct content type', async () => {
    const res = await apiPost('/api/export');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/zip');
    // Ensure we got actual binary data back
    const buffer = await res.arrayBuffer();
    expect(buffer.byteLength).toBeGreaterThan(0);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/export', { method: 'POST' }),
    );
    expect(res.status).toBe(401);
  });
});
