/**
 * The platform page's "Avg Response" is the average time partners took to confirm, in hours.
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
  const asked = new Date(Date.now() - 10 * HOUR);
  const confirm = async (name: string, hours: number | null) => {
    const [partner] = await db.insert(partners).values({ orgId: org.orgId, spaceId: org.spaceId, name }).returning();
    await db.insert(announcementAcks).values({
      announcementId: announcement!.id,
      partnerId: partner!.id,
      platform: 'slack',
      createdAt: asked,
      ...(hours === null ? {} : { status: 'acknowledged', acknowledgedAt: new Date(asked.getTime() + hours * HOUR) }),
    });
  };
  await confirm('a', 2);
  await confirm('b', 4);
  await confirm('waiting', null);
});

afterAll(async () => {
  await removeTestOrg(org);
});

describe('GET /api/analytics/platforms', () => {
  it('averages the hours between asking and confirming, leaving out partners who have not confirmed', async () => {
    const res = await org.call('GET', '/api/analytics/platforms');
    const body = (await res.json()) as { platforms: { platform: string; avgResponseHours: number }[] };
    expect(body.platforms.find((p) => p.platform === 'slack')?.avgResponseHours).toBe(3);
  });
});
