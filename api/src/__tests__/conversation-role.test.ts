/** Who may change, reply to, reclassify or note a conversation (SAAS_PRD.md section 16.3). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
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

vi.mock('../services/reply-dispatcher.js', () => ({
  dispatchReply: vi.fn().mockResolvedValue({ sent: true, platform: 'slack' }),
}));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let conversationId = '';
let channelId = '';
let sharedConversationId = '';
let sharedChannelId = '';
const members: Record<string, TestMember> = {};

const requests: Array<[string, (id: string) => [string, string, unknown]]> = [
  ['change', (id) => ['PATCH', `/api/conversations/${id}`, { status: 'resolved' }]],
  ['reply to', (id) => ['POST', `/api/conversations/${id}/reply`, { message: 'Thanks' }]],
  ['reclassify', (id) => ['POST', `/api/conversations/${id}/reclassify`, { classification: 'status' }]],
  ['note', (id) => ['POST', `/api/conversations/${id}/internal-note`, { note: 'Called them' }]],
];

beforeAll(async () => {
  org = await signUpTestOrg('conv-role');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'WS', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [ch] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'CR1', name: 'cr1' })
    .returning({ id: channels.id });
  channelId = ch!.id;
  await db.insert(channelSpaceAssignments).values({ channelId, spaceId: org.spaceId, assignedBy: org.userId });
  const [msg] = await db
    .insert(monitoredMessages)
    .values({
      orgId: org.orgId,
      channelId,
      senderId: 'U1',
      senderName: 'Partner',
      body: 'Is this live?',
      classification: 'question',
      confidence: 85,
      status: 'open',
      priority: 'normal',
      receivedAt: new Date(),
    })
    .returning({ id: monitoredMessages.id });
  conversationId = msg!.id;
  for (const role of ['space_operator', 'space_admin', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `conv-role-${role}`, role);
  }
  const [other] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Other team', createdBy: org.userId })
    .returning({ id: spaces.id });
  members['other_operator'] = await addTestMember(org, 'conv-role-other', 'space_operator');
  const otherId = members['other_operator'].userId;
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, otherId));
  await db
    .insert(spaceMembers)
    .values({ spaceId: other!.id, userId: otherId, role: 'space_operator', addedBy: org.userId });
  const [shared] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'CR2', name: 'cr2' })
    .returning({ id: channels.id });
  sharedChannelId = shared!.id;
  await db.insert(channelSpaceAssignments).values([
    { channelId: sharedChannelId, spaceId: org.spaceId, assignedBy: org.userId },
    { channelId: sharedChannelId, spaceId: other!.id, assignedBy: org.userId },
  ]);
  const [sharedMsg] = await db
    .insert(monitoredMessages)
    .values({
      orgId: org.orgId,
      channelId: sharedChannelId,
      senderId: 'U2',
      senderName: 'Partner',
      body: 'Shared question',
      classification: 'question',
      confidence: 85,
      status: 'open',
      priority: 'normal',
      receivedAt: new Date(),
    })
    .returning({ id: monitoredMessages.id });
  sharedConversationId = sharedMsg!.id;
}, 120_000);

afterAll(async () => {
  await getDb().delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await getDb()
    .delete(channelSpaceAssignments)
    .where(inArray(channelSpaceAssignments.channelId, [channelId, sharedChannelId]));
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

const unchanged = async () => {
  const [row] = await getDb().select().from(monitoredMessages).where(eq(monitoredMessages.id, conversationId));
  return row;
};

describe('a conversation in a Space', () => {
  it.each(['space_viewer', 'space_drafter'] as const)('cannot be changed, answered or noted by a %s', async (role) => {
    for (const [, build] of requests) {
      const [method, path, body] = build(conversationId);
      expect((await members[role]!.call(method, path, body)).status).toBe(403);
    }
    const row = await unchanged();
    expect(row?.status).toBe('open');
    expect(row?.classification).toBe('question');
    expect(row?.internalNotes ?? []).toHaveLength(0);
  });

  it.each(['space_viewer', 'space_drafter'] as const)('cannot get an AI suggested reply for a %s', async (role) => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    try {
      const res = await members[role]!.call('POST', `/api/conversations/${conversationId}/suggest-reply`, {});
      expect(res.status).toBe(403);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('cannot be changed by an Operator of another Space only', async () => {
    const res = await members['other_operator']!.call('PATCH', `/api/conversations/${conversationId}`, {
      status: 'resolved',
    });
    expect([403, 404]).toContain(res.status);
    expect((await unchanged())?.status).toBe('open');
  });

  it('can be changed by an Operator of any Space the channel is in', async () => {
    const res = await members['other_operator']!.call('PATCH', `/api/conversations/${sharedConversationId}`, {
      status: 'resolved',
    });
    expect(res.status).toBe(200);
  });

  it('can be changed by a Space Admin', async () => {
    expect(
      (await members['space_admin']!.call('PATCH', `/api/conversations/${conversationId}`, { status: 'open' })).status,
    ).toBe(200);
  });

  it('can still be read by a viewer', async () => {
    expect((await members['space_viewer']!.call('GET', `/api/conversations/${conversationId}`)).status).toBe(200);
  });

  it.each(requests)('can be %s by an Operator of the Space', async (_label, build) => {
    const [method, path, body] = build(conversationId);
    expect((await members['space_operator']!.call(method, path, body)).status).toBe(200);
  });

  it('can be changed by the Org Owner', async () => {
    const res = await org.call('PATCH', `/api/conversations/${conversationId}`, { status: 'open' });
    expect(res.status).toBe(200);
  });
});
