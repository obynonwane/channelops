/** Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import {
  announcements,
  channels,
  channelSpaceAssignments,
  linkClicks,
  partners,
  platformConnections,
} from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const URL = 'https://docs.example.com/guide';
let org: TestOrg;

async function addLink(connectionId: string, name: string, announcementId: string, clickCount: number) {
  const db = getDb();
  const [channel] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connectionId, platform: 'slack', externalId: name, name })
    .returning();
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: channel!.id, spaceId: org.spaceId, assignedBy: org.userId });
  const [partner] = await db.insert(partners).values({ orgId: org.orgId, spaceId: org.spaceId, name }).returning();
  await db.insert(linkClicks).values({
    announcementId,
    channelId: channel!.id,
    partnerId: partner!.id,
    originalUrl: URL,
    shortCode: `${name}-${Date.now()}`,
    clickCount,
  });
}

beforeAll(async () => {
  org = await signUpTestOrg('top-links');
  const db = getDb();
  const [connection] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'slack', meta: {} })
    .returning();
  const [announcement] = await db
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId: org.spaceId, title: 'Links', source: 'Hi', createdBy: org.userId })
    .returning();
  await addLink(connection!.id, 'alpha', announcement!.id, 3);
  await addLink(connection!.id, 'beta', announcement!.id, 4);
});

afterAll(async () => {
  await removeTestOrg(org);
});

describe('GET /api/analytics/links', () => {
  it('shows an address once, with the clicks of every channel and each partner counted', async () => {
    const res = await org.call('GET', '/api/analytics/links');
    const body = (await res.json()) as {
      topLinks: { originalUrl: string; clicks: number; uniquePartners: number }[];
      totalClicks: number;
    };
    expect(body.topLinks).toHaveLength(1);
    expect(body.topLinks[0]).toMatchObject({ originalUrl: URL, clicks: 7, uniquePartners: 2 });
    expect(body.totalClicks).toBe(7);
  });
});
