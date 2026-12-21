import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  channels,
  channelSpaceAssignments,
  monitoredMessages,
  platformConnections,
  slaBreaches,
  spaceMembers,
  spaces,
} from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../services/reply-dispatcher.js', () => ({
  dispatchReply: vi.fn().mockResolvedValue({ sent: true, platform: 'slack' }),
}));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let inOne: TestMember;
let inTwo: TestMember;
let spaceTwo = '';
const msg: Record<'one' | 'two' | 'both' | 'none', string> = { one: '', two: '', both: '', none: '' };

async function seedMessage(channelId: string, label: string): Promise<string> {
  const [row] = await getDb()
    .insert(monitoredMessages)
    .values({
      orgId: org.orgId,
      channelId,
      senderId: 'U1',
      senderName: label,
      body: `message ${label}`,
      classification: 'question',
      confidence: 85,
      status: 'open',
      priority: 'normal',
      receivedAt: new Date(),
    })
    .returning();
  return row!.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('conv-spaces');
  const db = getDb();
  const [two] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Second Space', createdBy: org.userId })
    .returning();
  spaceTwo = two!.id;

  inOne = await addTestMember(org, 'conv-member-one', 'space_operator');
  inTwo = await addTestMember(org, 'conv-member-two', 'space_viewer');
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
  const channel = async (name: string, inSpaces: string[]) => {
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
    for (const spaceId of inSpaces) {
      await db
        .insert(channelSpaceAssignments)
        .values({ channelId: ch!.id, spaceId, assignedBy: org.userId, isPrimary: false });
    }
    return ch!.id;
  };
  msg.one = await seedMessage(await channel('only-one', [org.spaceId]), 'one');
  msg.two = await seedMessage(await channel('only-two', [spaceTwo]), 'two');
  msg.both = await seedMessage(await channel('in-both', [org.spaceId, spaceTwo]), 'both');
  msg.none = await seedMessage(await channel('in-none', []), 'none');
});

afterAll(async () => {
  const db = getDb();
  await db.delete(slaBreaches).where(eq(slaBreaches.orgId, org.orgId));
  await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.spaceId, spaceTwo));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.spaceId, org.spaceId));
  await inOne.remove();
  await inTwo.remove();
  await db.delete(spaceMembers).where(eq(spaceMembers.spaceId, spaceTwo));
  await db.delete(spaces).where(eq(spaces.id, spaceTwo));
  await removeTestOrg(org);
});

const idsOf = async (res: Response) =>
  ((await res.json()) as { conversations: { id: string }[] }).conversations.map((c) => c.id);

describe('Conversations follow the Spaces of their channel', () => {
  it('a member sees the replies on channels in their Spaces, including a channel shared with another Space', async () => {
    const ids = await idsOf(await inOne.call('GET', '/api/conversations'));
    expect(ids).toContain(msg.one);
    expect(ids).toContain(msg.both);
    expect(ids).not.toContain(msg.two);
    expect(ids).not.toContain(msg.none);
  });

  it('a member of another Space sees theirs and the shared one', async () => {
    const ids = await idsOf(await inTwo.call('GET', '/api/conversations'));
    expect(ids).toContain(msg.two);
    expect(ids).toContain(msg.both);
    expect(ids).not.toContain(msg.one);
  });

  it('asking for a Space you are not in is not found', async () => {
    expect((await inOne.call('GET', `/api/conversations?spaceId=${spaceTwo}`)).status).toBe(404);
  });

  it('a Space id that is not an id is not found, not a server error', async () => {
    expect((await inOne.call('GET', '/api/conversations?spaceId=not-a-uuid')).status).toBe(404);
    expect((await inOne.call('GET', '/api/sla/breaches?spaceId=not-a-uuid')).status).toBe(404);
  });

  it('the owner sees every reply, including a channel in no Space, and can narrow to one Space', async () => {
    const all = await idsOf(await org.call('GET', '/api/conversations'));
    expect(all).toEqual(expect.arrayContaining([msg.one, msg.two, msg.both, msg.none]));
    const narrowed = await idsOf(await org.call('GET', `/api/conversations?spaceId=${spaceTwo}`));
    expect(narrowed).toContain(msg.two);
    expect(narrowed).toContain(msg.both);
    expect(narrowed).not.toContain(msg.one);
    expect(narrowed).not.toContain(msg.none);
  });

  it('opening a reply from another Space, or from a channel in no Space, is not found for a member', async () => {
    expect((await inOne.call('GET', `/api/conversations/${msg.one}`)).status).toBe(200);
    expect((await inOne.call('GET', `/api/conversations/${msg.two}`)).status).toBe(404);
    expect((await inOne.call('GET', `/api/conversations/${msg.none}`)).status).toBe(404);
    expect((await org.call('GET', `/api/conversations/${msg.none}`)).status).toBe(200);
  });

  it('changing, replying to, reclassifying or noting a reply from another Space is not found, and changes nothing', async () => {
    const other = `/api/conversations/${msg.two}`;
    expect((await inOne.call('PATCH', other, { status: 'resolved' })).status).toBe(404);
    expect((await inOne.call('POST', `${other}/reply`, { message: 'hi' })).status).toBe(404);
    expect((await inOne.call('POST', `${other}/reclassify`, { classification: 'noise' })).status).toBe(404);
    expect((await inOne.call('POST', `${other}/internal-note`, { note: 'x' })).status).toBe(404);
    const row = await getDb().query.monitoredMessages.findFirst({ where: eq(monitoredMessages.id, msg.two) });
    expect(row?.status).toBe('open');
    expect(row?.classification).toBe('question');
    expect((await inOne.call('PATCH', `/api/conversations/${msg.one}`, { status: 'resolved' })).status).toBe(200);
  });
});

describe('Search and SLA breaches follow the same rule', () => {
  it('global search finds only the replies a member may see', async () => {
    const res = await inOne.call('GET', '/api/search?q=message');
    const found = ((await res.json()) as { conversations: { id: string }[] }).conversations.map((c) => c.id);
    expect(found).toContain(msg.one);
    expect(found).not.toContain(msg.two);
    expect(found).not.toContain(msg.none);
  });

  it('SLA breaches are listed only for replies a member may see', async () => {
    const db = getDb();
    await db.insert(slaBreaches).values([
      { orgId: org.orgId, conversationId: msg.one },
      { orgId: org.orgId, conversationId: msg.two },
    ]);
    const res = await inOne.call('GET', '/api/sla/breaches');
    const rows = ((await res.json()) as { data: { conversationId: string }[] }).data.map((b) => b.conversationId);
    expect(rows).toContain(msg.one);
    expect(rows).not.toContain(msg.two);
    const owner = (
      (await (await org.call('GET', '/api/sla/breaches')).json()) as { data: { conversationId: string }[] }
    ).data;
    expect(owner.map((b) => b.conversationId)).toEqual(expect.arrayContaining([msg.one, msg.two]));
  });
});
