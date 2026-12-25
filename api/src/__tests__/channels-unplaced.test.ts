/**
 * Channels that are in no space are listed so the person can put them in one.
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
  channelSpaceAssignments,
  platformConnections,
} from '../db/index.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

const EMAIL = `vitest-unplaced-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let cookie = '';
let userId = '';
let orgId = '';
let spaceA = '';
let spaceB = '';
let connectionId = '';

const call = async (path: string, init: RequestInit = {}): Promise<Response> =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
    }),
  );

const unplacedNames = async (): Promise<string[]> => {
  const res = await call('/api/channels/unplaced');
  expect(res.status).toBe(200);
  return ((await res.json()) as { channels: { name: string }[] }).channels.map((c) => c.name).sort();
};

async function addChannel(name: string): Promise<string> {
  const [row] = await getDb()
    .insert(channels)
    .values({
      orgId,
      platformConnectionId: connectionId,
      platform: 'telegram',
      externalId: `${name}-${Date.now()}`,
      name,
    })
    .returning({ id: channels.id });
  return row!.id;
}

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Unplaced' }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  const token = (res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1];
  cookie = `better-auth.session_token=${token}`;
  for (let i = 0; i < 100 && !orgId; i++) {
    orgId = (await getDb().query.users.findFirst({ where: eq(users.id, userId) }))?.orgId ?? '';
    if (!orgId) await new Promise((r) => setTimeout(r, 200));
  }
  const db = getDb();
  spaceA = (await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
  const [b] = await db.insert(spaces).values({ orgId, name: 'Second', createdBy: userId }).returning({ id: spaces.id });
  spaceB = b!.id;
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId, platform: 'telegram', name: 'bot' })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
}, 40_000);

afterAll(async () => {
  const db = getDb();
  if (orgId) {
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

describe('GET /api/channels/unplaced', () => {
  it('lists the channels that are in no space, and drops one once it is put in a space', async () => {
    const loose = await addChannel('Loose one');
    const placed = await addChannel('Placed one');
    await getDb().insert(channelSpaceAssignments).values({ channelId: placed, spaceId: spaceA, assignedBy: userId });
    expect(await unplacedNames()).toEqual(['Loose one']);

    const res = await call(`/api/channels/${loose}/assign`, {
      method: 'POST',
      body: JSON.stringify({ spaceId: spaceB, audiences: ['Partners'] }),
    });
    expect(res.status).toBe(201);
    expect(await unplacedNames()).toEqual([]);
  });
});
