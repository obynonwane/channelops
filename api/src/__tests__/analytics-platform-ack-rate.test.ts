/** The platform page's confirmation rate counts partners who were asked and have not confirmed. Requires a live DATABASE_URL. */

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

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('ack-rate');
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
  await db
    .insert(deliveryLog)
    .values({ announcementId: announcement!.id, channelId: channel!.id, status: 'sent', sentAt: new Date() });
  const [failedChannel] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connection!.id, platform: 'slack', externalId: 'c2', name: 'c2' })
    .returning();
  await db
    .insert(deliveryLog)
    .values({ announcementId: announcement!.id, channelId: failedChannel!.id, status: 'failed' });
  const [unsentPartner] = await db
    .insert(partners)
    .values({ orgId: org.orgId, spaceId: org.spaceId, name: 'never reached' })
    .returning();
  await db
    .insert(announcementAcks)
    .values({ announcementId: announcement!.id, partnerId: unsentPartner!.id, channelId: failedChannel!.id });
  for (const [name, confirmed] of [
    ['a', true],
    ['b', false],
    ['c', false],
  ] as const) {
    const [partner] = await db.insert(partners).values({ orgId: org.orgId, spaceId: org.spaceId, name }).returning();
    await db.insert(announcementAcks).values({
      announcementId: announcement!.id,
      partnerId: partner!.id,
      channelId: channel!.id,
      ...(confirmed ? { status: 'acknowledged', platform: 'slack', acknowledgedAt: new Date() } : {}),
    });
  }
});

afterAll(async () => {
  await removeTestOrg(org);
});

describe('GET /api/analytics/platforms', () => {
  it('shows one confirmation out of three asked as 33%, leaving out a partner whose message never went out', async () => {
    const res = await org.call('GET', '/api/analytics/platforms');
    const body = (await res.json()) as { platforms: { platform: string; ackRate: number }[] };
    expect(body.platforms.find((p) => p.platform === 'slack')?.ackRate).toBe(33);
  });
});
