/** The announcements list counts what the operator reads: channels targeted, delivered, and partners who confirmed. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { announcements, announcementAcks, channels, deliveryLog, partners, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let announcementId = '';

beforeAll(async () => {
  org = await signUpTestOrg('anncounts');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [a] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'Cut-off',
      source: 'x',
      createdBy: org.userId,
      status: 'sent',
      requestAck: true,
    })
    .returning({ id: announcements.id });
  announcementId = a!.id;
  const statuses = ['sent', 'sent', 'sent', 'failed'];
  for (const [i, status] of statuses.entries()) {
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        platform: 'slack',
        externalId: `C${i}`,
        name: `c${i}`,
      })
      .returning({ id: channels.id });
    await db.insert(deliveryLog).values({ announcementId, channelId: ch!.id, status });
  }
  const acks = ['acknowledged', 'pending', 'pending'];
  for (const [i, status] of acks.entries()) {
    const [p] = await db
      .insert(partners)
      .values({ orgId: org.orgId, spaceId: org.spaceId, name: `p${i}` })
      .returning({ id: partners.id });
    await db.insert(announcementAcks).values({ announcementId, partnerId: p!.id, status });
  }
}, 30_000);

afterAll(() => removeTestOrg(org));

describe('GET /api/announcements counts', () => {
  it('counts only partners who confirmed, and every channel targeted', async () => {
    const res = await org.call('GET', '/api/announcements');
    const rows = ((await res.json()) as { announcements: Record<string, unknown>[] }).announcements;
    const row = rows.find((r) => r['id'] === announcementId)!;
    expect(row).toMatchObject({ deliveredCount: 3, targetedCount: 4, confirmedCount: 1 });
  });
});
