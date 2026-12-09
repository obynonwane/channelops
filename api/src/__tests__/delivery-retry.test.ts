/** Retrying one failed delivery, and who may. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, channels, deliveryLog, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

const { dispatchAdd } = vi.hoisted(() => ({ dispatchAdd: vi.fn() }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: dispatchAdd },
}));

let org: TestOrg;
let other: TestOrg;
let announcementId = '';
let connectionId = '';
let n = 0;
const members: TestMember[] = [];

async function seedDelivery(status: string, platform = 'slack') {
  const db = getDb();
  const [ch] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform,
      externalId: `C-${(n += 1)}`,
      name: `chan-${n}`,
    })
    .returning({ id: channels.id });
  await db.insert(deliveryLog).values({ announcementId, channelId: ch!.id, status, error: 'boom', attemptCount: 3 });
  return ch!.id;
}

async function row(channelId: string) {
  return getDb().query.deliveryLog.findFirst({
    where: and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)),
  });
}

const retry = (who: Pick<TestOrg, 'call'>, channelId: string) =>
  who.call('POST', `/api/announcements/${announcementId}/deliveries/${channelId}/retry`);

beforeAll(async () => {
  org = await signUpTestOrg('retryorg');
  other = await signUpTestOrg('retryother');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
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
  for (const [label, role] of [
    ['viewer', 'space_viewer'],
    ['drafter', 'space_drafter'],
    ['operator', 'space_operator'],
    ['spaceadmin', 'space_admin'],
  ] as const) {
    members.push(await addTestMember(org, `retry${label}`, role));
  }
}, 90_000);

afterAll(async () => {
  for (const m of members) await m.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
}, 60_000);

describe('POST /api/announcements/:id/deliveries/:channelId/retry', () => {
  it('resets a failed delivery and queues one send to that channel', async () => {
    dispatchAdd.mockClear();
    const channelId = await seedDelivery('failed');
    const res = await retry(org, channelId);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ retried: true });
    expect(await row(channelId)).toMatchObject({ status: 'pending', error: null, attemptCount: 0 });
    expect(dispatchAdd).toHaveBeenCalledTimes(1);
    expect(dispatchAdd).toHaveBeenCalledWith('channel-dispatch', {
      announcementId,
      channelId,
      env: 'live',
      manual: true,
    });
  });

  it('queues once when clicked twice: the second click finds it no longer failed', async () => {
    dispatchAdd.mockClear();
    const channelId = await seedDelivery('failed');
    expect((await retry(org, channelId)).status).toBe(202);
    const second = await retry(org, channelId);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: 'Only a failed send can be retried.' });
    expect(dispatchAdd).toHaveBeenCalledTimes(1);
  });

  it('refuses a delivery that did not fail', async () => {
    dispatchAdd.mockClear();
    const res = await retry(org, await seedDelivery('sent'));
    expect(res.status).toBe(409);
    expect(dispatchAdd).not.toHaveBeenCalled();
  });

  it('sends SMS to its own retry', async () => {
    dispatchAdd.mockClear();
    const res = await retry(org, await seedDelivery('failed', 'sms'));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Use Retry on the SMS banner.' });
    expect(dispatchAdd).not.toHaveBeenCalled();
  });

  it('is not found for another organisation, or an unknown channel', async () => {
    dispatchAdd.mockClear();
    const channelId = await seedDelivery('failed');
    expect((await retry(other, channelId)).status).toBe(404);
    expect((await retry(org, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect(dispatchAdd).not.toHaveBeenCalled();
    expect((await row(channelId))?.status).toBe('failed');
  });

  it.each([
    ['viewer', 0, 403],
    ['drafter', 1, 403],
    ['operator', 2, 202],
    ['space admin', 3, 202],
  ])('%s gets %i', async (_name, index, status) => {
    dispatchAdd.mockClear();
    const channelId = await seedDelivery('failed');
    const res = await retry(members[index]!, channelId);
    expect(res.status).toBe(status);
    if (status === 403) {
      expect(await res.json()).toEqual({ error: 'You need to be an operator in this space to retry a send.' });
      expect(dispatchAdd).not.toHaveBeenCalled();
      expect((await row(channelId))?.status).toBe('failed');
    }
  });
});

describe('retry edge cases', () => {
  it('retries a send the automatic retries gave up on', async () => {
    dispatchAdd.mockClear();
    const channelId = await seedDelivery('permanently_failed');
    expect((await retry(org, channelId)).status).toBe(202);
    expect(await row(channelId)).toMatchObject({ status: 'pending', error: null });
    expect(dispatchAdd).toHaveBeenCalledTimes(1);
  });

  it('puts the delivery back to failed, with a plain message, when the send cannot be queued', async () => {
    const channelId = await seedDelivery('failed');
    dispatchAdd.mockRejectedValueOnce(new Error('redis down'));
    const res = await retry(org, channelId);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Could not retry this send. Try again.' });
    expect(await row(channelId)).toMatchObject({
      status: 'failed',
      error: 'The retry could not be started. Try again.',
    });
  });
});

describe('GET /api/announcements/:id/delivery', () => {
  it('says which failed rows the caller may retry', async () => {
    const failed = await seedDelivery('failed');
    const sent = await seedDelivery('sent');
    const gaveUp = await seedDelivery('permanently_failed');
    const sms = await seedDelivery('failed', 'sms');
    const read = async (who: Pick<TestOrg, 'call'>) => {
      const res = await who.call('GET', `/api/announcements/${announcementId}/delivery`);
      const { delivery } = (await res.json()) as { delivery: { channelId: string; canRetry: boolean }[] };
      return (id: string) => delivery.find((d) => d.channelId === id)?.canRetry;
    };
    const asOwner = await read(org);
    expect(asOwner(failed)).toBe(true);
    expect(asOwner(sent)).toBe(false);
    expect(asOwner(gaveUp)).toBe(true);
    expect(asOwner(sms)).toBe(false);
    const asViewer = await read(members[0]!);
    expect(asViewer(failed)).toBe(false);
  });
});
