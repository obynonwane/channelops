/** Who may change, reply to, reclassify or note a conversation (SAAS_PRD.md section 16.3). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, channelSpaceAssignments, monitoredMessages, platformConnections } from '../db/index.js';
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
  for (const role of ['space_operator', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `conv-role-${role}`, role);
  }
}, 120_000);

afterAll(async () => {
  await getDb().delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await getDb().delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.channelId, channelId));
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe('a conversation in a Space', () => {
  it.each(['space_viewer', 'space_drafter'] as const)('cannot be changed, answered or noted by a %s', async (role) => {
    for (const [, build] of requests) {
      const [method, path, body] = build(conversationId);
      expect((await members[role]!.call(method, path, body)).status).toBe(403);
    }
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
