import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  channels,
  channelSpaceAssignments,
  monitoredMessages,
  platformConnections,
  spaceMembers,
  spaces,
} from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let inOne: TestMember;
let inTwo: TestMember;
let spaceTwo = '';
const names = ['only-one', 'only-two', 'in-both', 'in-none'] as const;

beforeAll(async () => {
  org = await signUpTestOrg('analytics-spaces');
  const db = getDb();
  const [two] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Second Space', createdBy: org.userId })
    .returning();
  spaceTwo = two!.id;
  inOne = await addTestMember(org, 'analytics-member-one', 'space_operator');
  inTwo = await addTestMember(org, 'analytics-member-two', 'space_viewer');
  await db
    .delete(spaceMembers)
    .where(and(eq(spaceMembers.userId, inTwo.userId), eq(spaceMembers.spaceId, org.spaceId)));
  await db
    .insert(spaceMembers)
    .values({ spaceId: spaceTwo, userId: inTwo.userId, role: 'space_viewer', addedBy: org.userId });

  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'WS' })
    .returning();
  const placement: Record<(typeof names)[number], string[]> = {
    'only-one': [org.spaceId],
    'only-two': [spaceTwo],
    'in-both': [org.spaceId, spaceTwo],
    'in-none': [],
  };
  for (const name of names) {
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        platform: 'slack',
        externalId: `C${name}${Date.now()}`,
        name,
        env: 'test',
      })
      .returning();
    for (const spaceId of placement[name]) {
      await db
        .insert(channelSpaceAssignments)
        .values({ channelId: ch!.id, spaceId, assignedBy: org.userId, isPrimary: false });
    }
    await db.insert(monitoredMessages).values({
      orgId: org.orgId,
      channelId: ch!.id,
      senderId: 'U1',
      senderName: name,
      body: `message ${name}`,
      classification: 'urgent',
      confidence: 85,
      status: 'open',
      priority: 'normal',
      receivedAt: new Date(),
    });
  }
});

afterAll(async () => {
  const db = getDb();
  await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.spaceId, spaceTwo));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.spaceId, org.spaceId));
  await inOne.remove();
  await inTwo.remove();
  await db.delete(spaceMembers).where(eq(spaceMembers.spaceId, spaceTwo));
  await db.delete(spaces).where(eq(spaces.id, spaceTwo));
  await removeTestOrg(org);
});

const classified = async (res: Response) =>
  ((await res.json()) as { data: { channelName: string }[] }).data.map((r) => r.channelName).sort();
const slackChannels = async (res: Response) =>
  ((await res.json()) as { platforms: { channelCount: number }[] }).platforms[0]?.channelCount ?? 0;

describe('Analytics follow the Spaces of their channel', () => {
  it('classification for a Space lists only the channels in that Space', async () => {
    const res = await org.call('GET', `/api/analytics/classification?spaceId=${spaceTwo}`);
    expect(await classified(res)).toEqual(['in-both', 'only-two']);
  });

  it('without a Space a member gets the union of their Spaces', async () => {
    expect(await classified(await inOne.call('GET', '/api/analytics/classification'))).toEqual(['in-both', 'only-one']);
    expect(await classified(await inTwo.call('GET', '/api/analytics/classification'))).toEqual(['in-both', 'only-two']);
  });

  it('the owner without a Space gets every channel, including one in no Space', async () => {
    expect(await classified(await org.call('GET', '/api/analytics/classification'))).toEqual([...names].sort());
  });

  it('a Space the person is not in is not found on every analytics route', async () => {
    for (const path of ['classification', 'delivery', 'acknowledgments', 'platforms', 'links']) {
      expect((await inOne.call('GET', `/api/analytics/${path}?spaceId=${spaceTwo}`)).status, path).toBe(404);
    }
  });

  it('a Space id that is not an id is not found', async () => {
    expect((await inOne.call('GET', '/api/analytics/platforms?spaceId=nope')).status).toBe(404);
  });

  it('platform channel counts follow the Space', async () => {
    expect(await slackChannels(await inOne.call('GET', '/api/analytics/platforms'))).toBe(2);
    expect(await slackChannels(await org.call('GET', '/api/analytics/platforms'))).toBe(4);
  });
});
