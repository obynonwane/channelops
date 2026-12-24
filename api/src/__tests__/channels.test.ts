/**
 * Channels routes integration tests — exercises /api/channels/* via app.fetch().
 *
 * Creates a platformConnection + channel directly via Drizzle in beforeAll
 * (no OAuth flow available in tests).
 *
 * Run with:
 *   npm test -- channels
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { addChannelAudiences } from '../repositories/audiences.js';
import { testAudienceId } from './helpers/test-org.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, platformConnections, channels } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-channels-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';
let testChannelId = '';

async function apiGet(path: string, withCookie = true): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      headers: withCookie ? { Cookie: sessionCookie } : {},
    }),
  );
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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Channels User' }),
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
  if (!appUser?.orgId) return;

  const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser.orgId) });
  createdSpaceId = space?.id ?? '';

  // Insert a platform connection + channel directly (no OAuth flow in tests)
  const [conn] = await db
    .insert(platformConnections)
    .values({
      orgId: appUser.orgId,
      platform: 'slack',
      name: 'Test Workspace',
    })
    .returning();

  const [ch] = await db
    .insert(channels)
    .values({
      orgId: appUser.orgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: `C${Date.now()}`,
      name: 'test-channel',
      env: 'test',
    })
    .returning();

  testChannelId = ch!.id;
  await addChannelAudiences(db, testChannelId, [await testAudienceId(appUser.orgId)]);
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(channels).where(eq(channels.orgId, appUser.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/channels', () => {
  it('returns 200 and includes the created channel', async () => {
    const res = await apiGet('/api/channels');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { channels: { id: string }[] };
    expect(Array.isArray(body.channels)).toBe(true);
    const ids = body.channels.map((c) => c.id);
    expect(ids).toContain(testChannelId);
  });

  it('returns 401 without a session', async () => {
    const res = await apiGet('/api/channels', false);
    expect(res.status).toBe(401);
  });

  it('filters by spaceId', async () => {
    const res = await apiGet(`/api/channels?spaceId=${createdSpaceId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { channels: unknown[] };
    expect(Array.isArray(body.channels)).toBe(true);
    // No assignment made, so result may be empty — just check shape
  });
});

describe('PATCH /api/channels/:channelId', () => {
  it('updates the channel name', async () => {
    const res = await apiPatch(`/api/channels/${testChannelId}`, { name: 'renamed-channel' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { channel: { name: string } };
    expect(body.channel.name).toBe('renamed-channel');
  });

  it('updates the env field', async () => {
    const res = await apiPatch(`/api/channels/${testChannelId}`, { env: 'live' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { channel: { env: string } };
    expect(body.channel.env).toBe('live');
  });

  it('returns 404 for a non-existent channel', async () => {
    const res = await apiPatch('/api/channels/00000000-0000-0000-0000-000000000000', { name: 'ghost' });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/channels/:id/effectiveness', () => {
  it('returns effectiveness score and rates', async () => {
    const res = await apiGet(`/api/channels/${testChannelId}/effectiveness`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      score: number;
      deliveredRate: number;
      confirmationRate: number;
      total: number;
      delivered: number;
      confirmed: number;
    };
    expect(typeof body.score).toBe('number');
    expect(typeof body.deliveredRate).toBe('number');
    expect(typeof body.confirmationRate).toBe('number');
  });

  it('returns 404 for non-existent channel', async () => {
    const res = await apiGet('/api/channels/00000000-0000-0000-0000-000000000000/effectiveness');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/channels/:channelId/onboarding-kit', () => {
  it('returns onboarding kit with subject and body', async () => {
    const res = await apiGet(`/api/channels/${testChannelId}/onboarding-kit`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { platform: string; channelName: string; subject: string; body: string };
    expect(typeof body.subject).toBe('string');
    expect(typeof body.body).toBe('string');
    expect(body.platform).toBe('slack');
  });

  it('returns 404 for non-existent channel', async () => {
    const res = await apiGet('/api/channels/00000000-0000-0000-0000-000000000000/onboarding-kit');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/channels/:id/reset-circuit', () => {
  it('resets the circuit breaker', async () => {
    const res = await apiPost(`/api/channels/${testChannelId}/reset-circuit`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reset: boolean };
    expect(body.reset).toBe(true);
  });

  it('returns 404 for non-existent channel', async () => {
    const res = await apiPost('/api/channels/00000000-0000-0000-0000-000000000000/reset-circuit', {});
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/channels/:channelId', () => {
  it('returns 404 for a non-existent channel', async () => {
    const res = await apiDelete('/api/channels/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });

  it('deletes the channel and returns deleted: true', async () => {
    const res = await apiDelete(`/api/channels/${testChannelId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: boolean };
    expect(body.deleted).toBe(true);
    // Clear so afterAll cleanup doesn't try to re-delete
    testChannelId = '';
  });
});
