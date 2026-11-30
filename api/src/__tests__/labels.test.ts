import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, labels } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-labels-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdLabelId = '';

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
async function apiPatch(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}
async function apiDelete(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { method: 'DELETE', headers: { Cookie: sessionCookie } }));
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Labels User' }),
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
    await db.delete(labels).where(eq(labels.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/labels', () => {
  it('returns 200 with empty labels array initially', async () => {
    const res = await apiGet('/api/labels');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { labels: unknown[] };
    expect(Array.isArray(body.labels)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/labels'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/labels', () => {
  it('creates a label and returns 201', async () => {
    const res = await apiPost('/api/labels', { name: 'Urgent', color: '#FF0000' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { label: { id: string; name: string; color: string } };
    expect(body.label.name).toBe('Urgent');
    expect(body.label.color).toBe('#FF0000');
    createdLabelId = body.label.id;
  });

  it('returns 409 for duplicate label name', async () => {
    const res = await apiPost('/api/labels', { name: 'Urgent' });
    expect(res.status).toBe(409);
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost('/api/labels', { color: '#00FF00' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid color format', async () => {
    const res = await apiPost('/api/labels', { name: 'Bad Color', color: 'red' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/labels (after create)', () => {
  it('returns the created label', async () => {
    const res = await apiGet('/api/labels');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { labels: { id: string }[] };
    expect(body.labels.some((l) => l.id === createdLabelId)).toBe(true);
  });
});

describe('PATCH /api/labels/:id', () => {
  it('updates label name', async () => {
    const res = await apiPatch(`/api/labels/${createdLabelId}`, { name: 'Critical' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { label: { name: string } };
    expect(body.label.name).toBe('Critical');
  });

  it('updates label color', async () => {
    const res = await apiPatch(`/api/labels/${createdLabelId}`, { color: '#0000FF' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { label: { color: string } };
    expect(body.label.color).toBe('#0000FF');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPatch('/api/labels/00000000-0000-0000-0000-000000000000', { name: 'Ghost' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/labels/:id', () => {
  it('deletes the label', async () => {
    const res = await apiDelete(`/api/labels/${createdLabelId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: boolean };
    expect(body.deleted).toBe(true);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/labels/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
