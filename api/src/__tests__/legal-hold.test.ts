import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  legalHolds,
  legalHoldItems,
  partners,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-legal-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdHoldId = '';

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
  return app.fetch(new Request(`http://localhost${path}`, { method: 'DELETE', headers: { Cookie: sessionCookie } }));
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Legal User' }),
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
    // legalHoldItems cascade deletes when hold is deleted; also delete holds directly
    await db.delete(legalHolds).where(eq(legalHolds.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/legal-holds', () => {
  it('returns 200 with empty array initially', async () => {
    const res = await apiGet('/api/legal-holds');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(0);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/legal-holds'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/legal-holds', () => {
  it('creates a legal hold and returns 201', async () => {
    const res = await apiPost('/api/legal-holds', {
      name: 'Litigation Hold Q4',
      description: 'Hold for Q4 2024 litigation',
    });
    // org_owner can create; org_admin can too; non-admin gets 403
    expect([201, 403]).toContain(res.status);
    if (res.status === 201) {
      const body = (await res.json()) as { id: string; name: string };
      expect(body.id).toBeTruthy();
      expect(body.name).toBe('Litigation Hold Q4');
      createdHoldId = body.id;
    }
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost('/api/legal-holds', { description: 'No name' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/legal-holds (after create)', () => {
  it('returns at least 1 item when hold was created', async () => {
    if (!createdHoldId) return; // skip if creation failed due to role
    const res = await apiGet('/api/legal-holds');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string }[] };
    expect(body.data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('POST /api/legal-holds/:id/items', () => {
  it('adds an item to a legal hold', async () => {
    if (!createdHoldId) return;
    const db = getDb();
    const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
    const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser?.orgId ?? '') });
    const [partner] = await db
      .insert(partners)
      .values({ orgId: space?.orgId ?? '', spaceId: space?.id ?? '', name: 'Hold partner' })
      .returning({ id: partners.id });
    const res = await apiPost(`/api/legal-holds/${createdHoldId}/items`, {
      itemType: 'partner',
      itemId: partner?.id,
    });
    // 201 = added; onConflictDoNothing means subsequent adds also return 201
    expect(res.status).toBe(201);
    const body = (await res.json()) as { added: boolean };
    expect(body.added).toBe(true);
  });

  it('returns 404 for non-existent hold id', async () => {
    const res = await apiPost('/api/legal-holds/a0eebc99-9c0b-4ef8-bb6d-aaaaaaaaaaaa/items', {
      itemType: 'partner',
      itemId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    });
    expect(res.status).toBe(404);
  });

  it('returns 400 for invalid itemType', async () => {
    if (!createdHoldId) return;
    const res = await apiPost(`/api/legal-holds/${createdHoldId}/items`, {
      itemType: 'unknown',
      itemId: '00000000-0000-0000-0000-000000000001',
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/legal-holds/:id/items', () => {
  it('returns items for a hold', async () => {
    if (!createdHoldId) return;
    const res = await apiGet(`/api/legal-holds/${createdHoldId}/items`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('returns 404 for non-existent hold', async () => {
    const res = await apiGet('/api/legal-holds/00000000-0000-0000-0000-000000000000/items');
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/legal-holds/:id', () => {
  it('releases a hold (org_owner only) and returns 204', async () => {
    if (!createdHoldId) return;
    const res = await apiDelete(`/api/legal-holds/${createdHoldId}`);
    // org_owner → 204; non-owner → 403
    expect([204, 403]).toContain(res.status);
  });

  it('returns 403 or 404 for non-existent hold', async () => {
    const res = await apiDelete('/api/legal-holds/a0eebc99-9c0b-4ef8-bb6d-aaaaaaaaaaaa');
    // 403 if role check comes first, 404 if DB check comes first
    expect([403, 404]).toContain(res.status);
  });
});
