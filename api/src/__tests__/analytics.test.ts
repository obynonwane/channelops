/**
 * Analytics routes integration tests — exercises /api/analytics/* via app.fetch().
 *
 * All endpoints are read-only DB aggregations; a fresh org returns empty/zero data.
 * No BullMQ mock needed.
 *
 * Run with:
 *   npm test -- analytics
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-analytics-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';

async function apiGet(path: string, withCookie = true): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      headers: withCookie ? { Cookie: sessionCookie } : {},
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Analytics User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed in beforeAll').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;

  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser.orgId) });
    createdSpaceId = space?.id ?? '';
  }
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

describe('GET /api/analytics/delivery', () => {
  it('returns 200 with expected shape for a fresh org', async () => {
    const res = await apiGet('/api/analytics/delivery');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      byPlatform: unknown[];
      trend: unknown[];
      totalSent: number;
      totalDelivered: number;
      totalFailed: number;
    };
    expect(Array.isArray(body.byPlatform)).toBe(true);
    expect(Array.isArray(body.trend)).toBe(true);
    expect(typeof body.totalSent).toBe('number');
    expect(typeof body.totalDelivered).toBe('number');
    expect(typeof body.totalFailed).toBe('number');
    // Fresh org has no delivery data
    expect(body.totalSent).toBe(0);
  });

  it('accepts valid ISO datetime range params', async () => {
    const from = '2024-01-01T00:00:00.000Z';
    const to = '2024-12-31T23:59:59.999Z';
    const res = await apiGet(`/api/analytics/delivery?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { byPlatform: unknown[] };
    expect(Array.isArray(body.byPlatform)).toBe(true);
  });

  it('accepts spaceId filter', async () => {
    const res = await apiGet(`/api/analytics/delivery?spaceId=${createdSpaceId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { byPlatform: unknown[] };
    expect(Array.isArray(body.byPlatform)).toBe(true);
  });

  it('returns 401 without a session', async () => {
    const res = await apiGet('/api/analytics/delivery', false);
    expect(res.status).toBe(401);
  });

  it('returns 400 for invalid from date', async () => {
    const res = await apiGet('/api/analytics/delivery?from=not-a-date');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/analytics/acknowledgments', () => {
  it('returns 200 with expected shape', async () => {
    const res = await apiGet('/api/analytics/acknowledgments');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      overall: { requested: number; confirmed: number; rate: number };
      byPartner: unknown[];
      trend: unknown[];
    };
    expect(typeof body.overall.requested).toBe('number');
    expect(typeof body.overall.confirmed).toBe('number');
    expect(typeof body.overall.rate).toBe('number');
    expect(Array.isArray(body.byPartner)).toBe(true);
    expect(Array.isArray(body.trend)).toBe(true);
  });

  it('accepts spaceId filter', async () => {
    const res = await apiGet(`/api/analytics/acknowledgments?spaceId=${createdSpaceId}`);
    expect(res.status).toBe(200);
  });
});

describe('GET /api/analytics/platforms', () => {
  it('returns 200 with platforms array', async () => {
    const res = await apiGet('/api/analytics/platforms');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { platforms: unknown[] };
    expect(Array.isArray(body.platforms)).toBe(true);
  });

  it('accepts spaceId filter', async () => {
    const res = await apiGet(`/api/analytics/platforms?spaceId=${createdSpaceId}`);
    expect(res.status).toBe(200);
  });
});

describe('GET /api/analytics/links', () => {
  it('returns 200 with topLinks and totalClicks', async () => {
    const res = await apiGet('/api/analytics/links');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { topLinks: unknown[]; totalClicks: number; clickToAckRate: number };
    expect(Array.isArray(body.topLinks)).toBe(true);
    expect(typeof body.totalClicks).toBe('number');
    expect(typeof body.clickToAckRate).toBe('number');
  });
});

describe('GET /api/analytics/classification', () => {
  it('returns 200 with data array', async () => {
    const res = await apiGet('/api/analytics/classification');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
  });
});
