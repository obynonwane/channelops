/**
 * The web hides Spaces until there are two, and Partners and Segments until a channel exists: the api says how many
 * active spaces the organisation has and whether it has any channel.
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
  channels,
  platformConnections,
} from '../db/index.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

const EMAIL = `vitest-spacecount-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let cookie = '';
let userId = '';
let orgId = '';

const getJson = async <T>(path: string): Promise<T> => {
  const res = await app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: cookie } }));
  expect(res.status).toBe(200);
  return (await res.json()) as T;
};

async function signUp(): Promise<void> {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Space Count' }),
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

describe('GET /api/spaces activeSpaceCount', () => {
  it('is 1 for a new organisation', async () => {
    const body = await getJson<{ activeSpaceCount: number }>('/api/spaces');
    expect(body.activeSpaceCount).toBe(1);
  });

  it('counts every active space in the organisation, not only the caller\'s, and not archived ones', async () => {
    const db = getDb();
    await db.insert(spaces).values({ orgId, name: 'Not mine', createdBy: userId });
    await db.insert(spaces).values({ orgId, name: 'Old', createdBy: userId, status: 'archived' });
    const body = await getJson<{ activeSpaceCount: number; spaces: unknown[] }>('/api/spaces');
    expect(body.activeSpaceCount).toBe(2);
    expect(body.spaces.length).toBe(1);
  });
});

describe('GET /api/onboarding/status hasChannels', () => {
  it('is false until the organisation has a channel, then true', async () => {
    const before = await getJson<{ hasChannels: boolean }>('/api/onboarding/status');
    expect(before.hasChannels).toBe(false);
    const db = getDb();
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId, platform: 'telegram', name: 'bot' })
      .returning({ id: platformConnections.id });
    await db.insert(channels).values({
      orgId,
      platformConnectionId: conn!.id,
      platform: 'telegram',
      externalId: `c-${Date.now()}`,
      name: 'Selkon One',
    });
    const after = await getJson<{ hasChannels: boolean }>('/api/onboarding/status');
    expect(after.hasChannels).toBe(true);
  });
});
