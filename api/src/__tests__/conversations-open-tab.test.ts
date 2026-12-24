/**
 * Messages from a partner arrive as "pending"; the Open tab asks for status=open and has to show them. Requires a live
 * DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, channelSpaceAssignments, monitoredMessages, platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('conv-open-tab');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [channel] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'c1', name: 'general' })
    .returning({ id: channels.id });
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: channel!.id, spaceId: org.spaceId, assignedBy: org.userId });
  await db.insert(monitoredMessages).values([
    { orgId: org.orgId, channelId: channel!.id, body: 'Just arrived', status: 'pending' },
    { orgId: org.orgId, channelId: channel!.id, body: 'Reopened', status: 'open' },
    { orgId: org.orgId, channelId: channel!.id, body: 'Done', status: 'resolved' },
  ]);
}, 60_000);

afterAll(async () => {
  await getDb().delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/conversations?status=open', () => {
  it('lists a new (pending) message and a reopened one, not a resolved one', async () => {
    const res = await org.call('GET', `/api/conversations?spaceId=${org.spaceId}&status=open`);
    const page = (await res.json()) as { conversations: { body: string }[]; total?: number };
    expect(page.conversations.map((c) => c.body).sort()).toEqual(['Just arrived', 'Reopened']);
    expect(page.total).toBe(2);
  });

  it('names the channel and platform when one conversation is read', async () => {
    const list = await org.call('GET', `/api/conversations?spaceId=${org.spaceId}&status=resolved`);
    const id = ((await list.json()) as { conversations: { id: string }[] }).conversations[0]!.id;
    const res = await org.call('GET', `/api/conversations/${id}`);
    const { conversation } = (await res.json()) as { conversation: { channelName: string; channelPlatform: string } };
    expect(conversation.channelName).toBe('general');
    expect(conversation.channelPlatform).toBe('slack');
  });
});
