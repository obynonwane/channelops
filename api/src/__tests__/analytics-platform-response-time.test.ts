/**
 * The platform page's "Avg Response" is the average time partners took to confirm after the message was sent, in hours.
 * Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import {
  announcementAcks,
  announcements,
  channels,
  channelSpaceAssignments,
  partners,
  deliveryLog,
  platformConnections,
} from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const HOUR = 3_600_000;
let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('response-time');
  const db = getDb();
  const [connection] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'slack', meta: {} })
    .returning();
  const [channel] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connection!.id, platform: 'slack', externalId: 'c1', name: 'c1' })
    .returning();
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: channel!.id, spaceId: org.spaceId, assignedBy: org.userId });
  const [announcement] = await db
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId: org.spaceId, title: 'Hi', source: 'Hi', createdBy: org.userId })
    .returning();
  const approved = new Date(Date.now() - 100 * HOUR);
  const sent = new Date(Date.now() - 10 * HOUR);
  await db
    .insert(deliveryLog)
    .values({ announcementId: announcement!.id, channelId: channel!.id, status: 'sent', sentAt: sent });
  const confirm = async (name: string, hours: number | null, ch = channel!, platform = 'slack') => {
    const [partner] = await db.insert(partners).values({ orgId: org.orgId, spaceId: org.spaceId, name }).returning();
    await db.insert(announcementAcks).values({
      announcementId: announcement!.id,
      partnerId: partner!.id,
      channelId: ch.id,
      createdAt: approved,
      ...(hours === null
        ? {}
        : { status: 'acknowledged', platform, acknowledgedAt: new Date(sent.getTime() + hours * HOUR) }),
    });
  };
  await confirm('a', 2);
  await confirm('b', 4);
  await confirm('waiting', null);

  const [fastChannel] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connection!.id,
      platform: 'telegram',
      externalId: 'c2',
      name: 'c2',
    })
    .returning();
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: fastChannel!.id, spaceId: org.spaceId, assignedBy: org.userId });
  await db
    .insert(deliveryLog)
    .values({ announcementId: announcement!.id, channelId: fastChannel!.id, status: 'sent', sentAt: sent });
  await confirm('quick', 1 / 60, fastChannel!, 'telegram');
  const [quietChannel] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connection!.id,
      platform: 'discord',
      externalId: 'c3',
      name: 'c3',
    })
    .returning();
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: quietChannel!.id, spaceId: org.spaceId, assignedBy: org.userId });
});

afterAll(async () => {
  await removeTestOrg(org);
});

describe('GET /api/analytics/platforms', () => {
  it('averages the hours from the send to the confirmation, not from approval, and leaves out partners who have not confirmed', async () => {
    const res = await org.call('GET', '/api/analytics/platforms');
    const body = (await res.json()) as { platforms: { platform: string; avgResponseHours: number | null }[] };
    expect(body.platforms.find((p) => p.platform === 'slack')?.avgResponseHours).toBe(3);
  });

  it('keeps a confirmation under three minutes visible, and says nothing when nobody has confirmed', async () => {
    const res = await org.call('GET', '/api/analytics/platforms');
    const body = (await res.json()) as { platforms: { platform: string; avgResponseHours: number | null }[] };
    expect(body.platforms.find((p) => p.platform === 'telegram')?.avgResponseHours).toBe(0.02);
    expect(body.platforms.find((p) => p.platform === 'discord')?.avgResponseHours).toBeNull();
  });
});
