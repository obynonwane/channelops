/** The SMS retry banner also retries sends that were given up. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, channels, deliveryLog, platformConnections, smsCreditAccounts } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

const { dispatchAdd } = vi.hoisted(() => ({ dispatchAdd: vi.fn() }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: dispatchAdd },
}));

let org: TestOrg;
let announcementId = '';
let connectionId = '';
let n = 0;

async function seedSms(status: string) {
  const db = getDb();
  const [ch] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform: 'sms',
      externalId: `+1555000${(n += 1)}`,
      name: `sms-${n}`,
    })
    .returning({ id: channels.id });
  await db.insert(deliveryLog).values({ announcementId, channelId: ch!.id, status, error: 'boom', attemptCount: 3 });
  return ch!.id;
}

const row = (channelId: string) =>
  getDb().query.deliveryLog.findFirst({
    where: and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)),
  });

beforeAll(async () => {
  org = await signUpTestOrg('smsgivenup');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'sms', name: 'SMS', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  const [a] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'Cut-off',
      source: 'x',
      createdBy: org.userId,
      status: 'sent',
    })
    .returning({ id: announcements.id });
  announcementId = a!.id;
  await db.insert(smsCreditAccounts).values({ orgId: org.orgId, balance: 10 });
}, 60_000);

afterAll(async () => {
  await getDb().delete(smsCreditAccounts).where(eq(smsCreditAccounts.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('POST /api/announcements/:id/retry-sms-failed', () => {
  it('retries a given-up SMS send from the start, and leaves a sent one alone', async () => {
    dispatchAdd.mockClear();
    const gaveUp = await seedSms('permanently_failed');
    const failed = await seedSms('failed');
    const sent = await seedSms('sent');

    const res = await org.call('POST', `/api/announcements/${announcementId}/retry-sms-failed`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ retried: 2 });

    expect(await row(gaveUp)).toMatchObject({ status: 'pending', error: null, attemptCount: 0 });
    expect(await row(failed)).toMatchObject({ status: 'pending', error: null, attemptCount: 0 });
    expect(await row(sent)).toMatchObject({ status: 'sent', attemptCount: 3 });
    expect(dispatchAdd).toHaveBeenCalledTimes(2);
  });
});
