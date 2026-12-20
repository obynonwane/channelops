/**
 * Before the first send: the setup checklist counts a channel only when it is in the space the person works in, and
 * formatting a draft with no channel to send to says so in plain words.
 *
 * Requires a live DATABASE_URL (a throwaway user, organisation, spaces and channels are created and removed).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  announcements,
  auditLog,
  channels,
  channelSpaceAssignments,
  platformConnections,
} from '../db/index.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

const EMAIL = `vitest-firstsend-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let cookie = '';
let userId = '';
let orgId = '';

const call = async (path: string, init: RequestInit = {}): Promise<Response> =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
    }),
  );

const status = async (
  spaceId?: string,
): Promise<{ channelConnected: boolean; hasChannels: boolean; complete: boolean }> => {
  const res = await call(`/api/onboarding/status${spaceId ? `?spaceId=${spaceId}` : ''}`);
  expect(res.status).toBe(200);
  return (await res.json()) as { channelConnected: boolean; hasChannels: boolean; complete: boolean };
};

async function signUp(): Promise<void> {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'First Send' }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  const token = (res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1];
  cookie = `better-auth.session_token=${token}`;
}

async function waitForOrg(): Promise<void> {
  for (let i = 0; i < 100 && !orgId; i++) {
    orgId = (await getDb().query.users.findFirst({ where: eq(users.id, userId) }))?.orgId ?? '';
    if (!orgId) await new Promise((r) => setTimeout(r, 200));
  }
}

beforeAll(async () => {
  await signUp();
  await waitForOrg();
}, 40_000);

afterAll(async () => {
  const db = getDb();
  if (orgId) {
    await db.delete(auditLog).where(eq(auditLog.orgId, orgId));
    await db.delete(announcements).where(eq(announcements.orgId, orgId));
    await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.assignedBy, userId));
    await db.delete(channels).where(eq(channels.orgId, orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    await db.delete(spaces).where(eq(spaces.orgId, orgId));
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(orgs).where(eq(orgs.id, orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

let spaceA = '';
let spaceB = '';
let connectionId = '';

beforeAll(async () => {
  const db = getDb();
  spaceA = (await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
  const [b] = await db.insert(spaces).values({ orgId, name: 'Second', createdBy: userId }).returning({ id: spaces.id });
  spaceB = b!.id;
  await db.insert(spaceMembers).values({ spaceId: spaceB, userId, role: 'space_admin', addedBy: userId });
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId, platform: 'telegram', name: 'bot' })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
});

describe('POST /api/announcements/:id/format with no channel', () => {
  it('answers in plain words, with no "Error:" prefix and no mention of a space', async () => {
    const created = await call('/api/announcements', {
      method: 'POST',
      body: JSON.stringify({ spaceId: spaceA, title: 'Hello', source: 'Hello partners' }),
    });
    expect(created.status).toBe(201);
    const { announcement } = (await created.json()) as { announcement: { id: string } };
    const res = await call(`/api/announcements/${announcement.id}/format`, { method: 'POST' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('There is no channel to send to yet. Connect one under Settings → Integrations.');
  });
});

describe('GET /api/onboarding/status with a space', () => {
  it('counts a live channel only in the space it is in', async () => {
    const db = getDb();
    const [ch] = await db
      .insert(channels)
      .values({
        orgId,
        platformConnectionId: connectionId,
        platform: 'telegram',
        externalId: `c-${Date.now()}`,
        name: 'Selkon One',
      })
      .returning({ id: channels.id });
    await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId: spaceB, assignedBy: userId });

    expect((await status()).channelConnected).toBe(true);
    expect((await status(spaceB)).channelConnected).toBe(true);
    expect((await status(spaceA)).channelConnected).toBe(false);
    expect((await status(spaceA)).hasChannels).toBe(true);
  });

  it('keeps setup complete for the whole organisation whichever space is asked about', async () => {
    const db = getDb();
    await db.insert(users).values({ email: `mate-${Date.now()}@example.com`, name: 'Mate', orgId });
    await db.insert(channels).values({
      orgId,
      platformConnectionId: connectionId,
      platform: 'telegram',
      externalId: `t-${Date.now()}`,
      name: 'Test one',
      env: 'test',
    });
    expect((await status()).complete).toBe(true);
    expect((await status(spaceB)).complete).toBe(true);
    expect((await status(spaceA)).complete).toBe(true);
  });

  it('refuses a space the caller does not belong to, or one that does not exist', async () => {
    const [other] = await getDb()
      .insert(spaces)
      .values({ orgId, name: 'Not mine', createdBy: userId })
      .returning({ id: spaces.id });
    expect((await call(`/api/onboarding/status?spaceId=${other!.id}`)).status).toBe(403);
    expect((await call('/api/onboarding/status?spaceId=00000000-0000-4000-8000-000000000000')).status).toBe(403);
    expect((await call('/api/onboarding/status?spaceId=nope')).status).toBe(400);
  });
});
