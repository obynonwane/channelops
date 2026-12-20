/**
 * A channel with no space belongs to the organisation's first space: it shows up when that space's channels are
 * listed, and a channel already in another space stays there.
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

const EMAIL = `vitest-chspace-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let cookie = '';
let userId = '';
let orgId = '';
let firstSpaceId = '';
let secondSpaceId = '';
let connectionId = '';

const listChannels = async (spaceId: string): Promise<string[]> => {
  const res = await app.fetch(
    new Request(`http://localhost/api/channels?spaceId=${spaceId}`, { headers: { Cookie: cookie } }),
  );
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

async function signUp(): Promise<void> {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Channel Space' }),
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
  const db = getDb();
  firstSpaceId = (await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
  const [second] = await db
    .insert(spaces)
    .values({ orgId, name: 'Second', createdBy: userId })
    .returning({ id: spaces.id });
  secondSpaceId = second!.id;
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId, platform: 'telegram', name: 'bot' })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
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

describe('a channel with no space', () => {
  it('shows up in the organisation’s first space', async () => {
    await addChannel('Selkon One');
    expect(await listChannels(firstSpaceId)).toEqual(['Selkon One']);
  });

  it('is assigned once, so listing again does not duplicate it', async () => {
    await listChannels(firstSpaceId);
    expect(await listChannels(firstSpaceId)).toEqual(['Selkon One']);
    const rows = await getDb()
      .select({ id: channelSpaceAssignments.id })
      .from(channelSpaceAssignments)
      .where(eq(channelSpaceAssignments.spaceId, firstSpaceId));
    expect(rows).toHaveLength(1);
  });

  it('is not taken into a later space', async () => {
    await addChannel('Loose channel');
    expect(await listChannels(secondSpaceId)).toEqual([]);
  });

  it('leaves a channel that is already in another space where it is', async () => {
    const id = await addChannel('Partner news');
    await getDb().insert(channelSpaceAssignments).values({ channelId: id, spaceId: secondSpaceId, assignedBy: userId });
    expect(await listChannels(firstSpaceId)).toEqual(['Loose channel', 'Selkon One']);
    expect(await listChannels(secondSpaceId)).toEqual(['Partner news']);
  });
});
