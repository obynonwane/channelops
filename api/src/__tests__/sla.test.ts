import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, slaConfigs } from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-sla-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdConfigId = '';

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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest SLA User' }),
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
    await db.delete(slaConfigs).where(eq(slaConfigs.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/sla/configs', () => {
  it('returns 200 with empty array initially', async () => {
    const res = await apiGet('/api/sla/configs');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(0);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/sla/configs'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/sla/configs', () => {
  it('creates an SLA config and returns 201', async () => {
    const res = await apiPost('/api/sla/configs', {
      name: 'Critical SLA',
      responseTimeMinutes: 60,
      priority: 'urgent',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; name: string; priority: string };
    expect(body.id).toBeTruthy();
    expect(body.name).toBe('Critical SLA');
    expect(body.priority).toBe('urgent');
    createdConfigId = body.id;
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost('/api/sla/configs', { responseTimeMinutes: 60 });
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing responseTimeMinutes', async () => {
    const res = await apiPost('/api/sla/configs', { name: 'No Minutes' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/sla/configs (after create)', () => {
  it('returns at least 1 item', async () => {
    const res = await apiGet('/api/sla/configs');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string }[] };
    expect(body.data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('PATCH /api/sla/configs/:id', () => {
  it('updates the config name', async () => {
    const res = await apiPatch(`/api/sla/configs/${createdConfigId}`, { name: 'Updated SLA' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { name: string };
    expect(body.name).toBe('Updated SLA');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPatch('/api/sla/configs/00000000-0000-0000-0000-000000000000', { name: 'Ghost' });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/sla/breaches', () => {
  it('returns 200 with empty array for new org', async () => {
    const res = await apiGet('/api/sla/breaches');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('returns empty array with valid date range', async () => {
    const res = await apiGet('/api/sla/breaches?from=2024-01-01&to=2025-01-01');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('returns 400 for invalid from date', async () => {
    const res = await apiGet('/api/sla/breaches?from=not-a-date');
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/sla/configs/:id', () => {
  it('deletes the config and returns 204', async () => {
    const res = await apiDelete(`/api/sla/configs/${createdConfigId}`);
    expect(res.status).toBe(204);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/sla/configs/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
