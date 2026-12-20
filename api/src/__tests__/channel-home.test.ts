/**
 * A channel a connection creates goes into the connection's home space, else the organisation's only space, else
 * nowhere. A channel already in a space stays there.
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
import { placeConnectionChannelsInHomeSpace, setConnectionHomeSpace } from '../services/channel-home.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

const EMAIL = `vitest-chhome-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let userId = '';
let orgId = '';
let firstSpace = '';
let secondSpace = '';
let seq = 0;

async function signUp(): Promise<void> {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Channel Home' }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
}

async function waitForOrg(): Promise<void> {
  for (let i = 0; i < 100 && !orgId; i++) {
    orgId = (await getDb().query.users.findFirst({ where: eq(users.id, userId) }))?.orgId ?? '';
    if (!orgId) await new Promise((r) => setTimeout(r, 200));
  }
}

async function newConnection(meta: Record<string, unknown> = {}): Promise<string> {
  const [row] = await getDb()
    .insert(platformConnections)
    .values({ orgId, platform: 'slack', name: `ws-${++seq}`, meta })
    .returning({ id: platformConnections.id });
  return row!.id;
}

async function newChannel(connectionId: string, name: string): Promise<string> {
  const [row] = await getDb()
    .insert(channels)
    .values({ orgId, platformConnectionId: connectionId, platform: 'slack', externalId: `${name}-${++seq}`, name })
    .returning({ id: channels.id });
  return row!.id;
}

const spaceOf = async (channelId: string): Promise<string[]> =>
  (
    await getDb()
      .select({ spaceId: channelSpaceAssignments.spaceId })
      .from(channelSpaceAssignments)
      .where(eq(channelSpaceAssignments.channelId, channelId))
  ).map((r) => r.spaceId);

beforeAll(async () => {
  await signUp();
  await waitForOrg();
  firstSpace = (await getDb().query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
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

describe('an organisation with one space', () => {
  it('puts the new channels of a connection with no home space into the only space', async () => {
    const conn = await newConnection();
    const ch = await newChannel(conn, 'general');
    await placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]);
    expect(await spaceOf(ch)).toEqual([firstSpace]);
  });
});

describe('an organisation with several spaces', () => {
  beforeAll(async () => {
    const [second] = await getDb()
      .insert(spaces)
      .values({ orgId, name: 'Second', createdBy: userId })
      .returning({ id: spaces.id });
    secondSpace = second!.id;
  });

  it('puts the channels of a connection into its home space', async () => {
    const conn = await newConnection();
    await setConnectionHomeSpace(getDb(), orgId, conn, secondSpace);
    const ch = await newChannel(conn, 'launch');
    await placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]);
    expect(await spaceOf(ch)).toEqual([secondSpace]);
  });

  it('keeps what else is in the connection meta when it sets the home space', async () => {
    const conn = await newConnection({ teamName: 'Acme' });
    await setConnectionHomeSpace(getDb(), orgId, conn, secondSpace);
    const row = await getDb().query.platformConnections.findFirst({ where: eq(platformConnections.id, conn) });
    expect(row?.meta).toEqual({ teamName: 'Acme', homeSpaceId: secondSpace });
  });

  it('leaves a channel in no space when the connection has no home space', async () => {
    const conn = await newConnection();
    const ch = await newChannel(conn, 'loose');
    await placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]);
    expect(await spaceOf(ch)).toEqual([]);
  });

  it('leaves a channel that is already in a space where it is', async () => {
    const conn = await newConnection();
    await setConnectionHomeSpace(getDb(), orgId, conn, secondSpace);
    const ch = await newChannel(conn, 'kept');
    await getDb().insert(channelSpaceAssignments).values({ channelId: ch, spaceId: firstSpace, assignedBy: userId });
    await placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]);
    expect(await spaceOf(ch)).toEqual([firstSpace]);
  });

  it('ignores a home space that is not in the organisation', async () => {
    const conn = await newConnection();
    await setConnectionHomeSpace(getDb(), orgId, conn, '00000000-0000-4000-8000-000000000000');
    const ch = await newChannel(conn, 'nowhere');
    await placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]);
    expect(await spaceOf(ch)).toEqual([]);
    const row = await getDb().query.platformConnections.findFirst({ where: eq(platformConnections.id, conn) });
    expect(row?.meta).toEqual({});
  });

  it('places only the channels it is given, not others of the connection that were left out of a space', async () => {
    const conn = await newConnection();
    await setConnectionHomeSpace(getDb(), orgId, conn, secondSpace);
    const given = await newChannel(conn, 'given');
    const left = await newChannel(conn, 'left-out');
    await placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [given]);
    expect(await spaceOf(given)).toEqual([secondSpace]);
    expect(await spaceOf(left)).toEqual([]);
  });

  it('is safe to run twice at the same time', async () => {
    const conn = await newConnection();
    await setConnectionHomeSpace(getDb(), orgId, conn, secondSpace);
    const ch = await newChannel(conn, 'twice');
    await Promise.all([
      placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]),
      placeConnectionChannelsInHomeSpace(getDb(), orgId, conn, [ch]),
    ]);
    expect(await spaceOf(ch)).toEqual([secondSpace]);
  });
});
