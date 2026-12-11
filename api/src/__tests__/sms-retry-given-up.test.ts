/** The SMS retry banner also retries sends that were given up. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  channelHealth,
  channels,
  deliveryLog,
  creditWallets,
  platformConnections,
  systemSettings,
} from '../db/index.js';
import { grantCredits } from '../services/credits.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg } from './helpers/test-org.js';

const { dispatchAdd } = vi.hoisted(() => ({ dispatchAdd: vi.fn() }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: dispatchAdd },
}));

let org: TestOrg;
let savedSwitch: string | undefined;
let announcementId = '';
let connectionId = '';
let n = 0;

async function seedSms(status: string, over: { connection?: string; circuitOpen?: boolean; env?: string } = {}) {
  const db = getDb();
  const [ch] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: over.connection ?? connectionId,
      platform: 'sms',
      ...(over.env && { env: over.env }),
      externalId: `+1555000${(n += 1)}`,
      name: `sms-${n}`,
    })
    .returning({ id: channels.id });
  if (over.circuitOpen) await db.insert(channelHealth).values({ channelId: ch!.id, circuitOpen: true });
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
  savedSwitch = (await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'credits_enforced') }))?.value;
  await db
    .insert(systemSettings)
    .values({ key: 'credits_enforced', value: 'true', description: 'test' })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: 'true' } });
  await setBalance(10);
}, 60_000);

afterAll(async () => {
  const db = getDb();
  if (savedSwitch === undefined) await db.delete(systemSettings).where(eq(systemSettings.key, 'credits_enforced'));
  else await db.update(systemSettings).set({ value: savedSwitch }).where(eq(systemSettings.key, 'credits_enforced'));
  await removeTestOrg(org);
}, 60_000);

const retry = (who: Pick<TestOrg, 'call'> = org) =>
  who.call('POST', `/api/announcements/${announcementId}/retry-sms-failed`);

async function setBalance(balance: number) {
  const db = getDb();
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
  if (balance > 0) {
    await grantCredits(db, {
      orgId: org.orgId,
      userId: org.userId,
      type: 'sms',
      bucket: 'topup',
      amount: balance,
      reason: 'purchase',
    });
  }
}

async function settle() {
  await getDb().delete(deliveryLog).where(eq(deliveryLog.announcementId, announcementId));
}

describe('POST /api/announcements/:id/retry-sms-failed', () => {
  it('retries a given-up SMS send from the start, and leaves a sent one alone', async () => {
    await settle();
    dispatchAdd.mockClear();
    const gaveUp = await seedSms('permanently_failed');
    const failed = await seedSms('failed');
    const sent = await seedSms('sent');

    const res = await retry();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ retried: 2 });

    expect(await row(gaveUp)).toMatchObject({ status: 'pending', error: null, attemptCount: 0 });
    expect(await row(failed)).toMatchObject({ status: 'pending', error: null, attemptCount: 0 });
    expect(await row(sent)).toMatchObject({ status: 'sent', attemptCount: 3 });
    expect(dispatchAdd).toHaveBeenCalledTimes(2);
    expect(dispatchAdd).toHaveBeenCalledWith('channel-dispatch', {
      announcementId,
      channelId: gaveUp,
      env: 'live',
      manual: true,
    });
  });

  it('queues each channel once when the button is pressed twice', async () => {
    await settle();
    dispatchAdd.mockClear();
    await seedSms('permanently_failed');
    expect(await (await retry()).json()).toEqual({ retried: 1 });
    expect(await (await retry()).json()).toEqual({ retried: 0 });
    expect(dispatchAdd).toHaveBeenCalledTimes(1);
  });

  it('uses the channel own environment', async () => {
    await settle();
    dispatchAdd.mockClear();
    const testChannel = await seedSms('failed', { env: 'test' });
    await retry();
    expect(dispatchAdd).toHaveBeenCalledWith('channel-dispatch', {
      announcementId,
      channelId: testChannel,
      env: 'test',
      manual: true,
    });
  });

  it('leaves a channel with an open circuit alone', async () => {
    await settle();
    dispatchAdd.mockClear();
    const open = await seedSms('permanently_failed', { circuitOpen: true });
    expect(await (await retry()).json()).toEqual({ retried: 0 });
    expect(await row(open)).toMatchObject({ status: 'permanently_failed' });
    expect(dispatchAdd).not.toHaveBeenCalled();
  });

  it('leaves a send on the org own SMS account alone', async () => {
    await settle();
    dispatchAdd.mockClear();
    const [own] = await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'sms', name: 'Own', status: 'active', meta: { accountSid: 'AC1' } })
      .returning({ id: platformConnections.id });
    const byok = await seedSms('failed', { connection: own!.id });
    expect(await (await retry()).json()).toEqual({ retried: 0 });
    expect(await row(byok)).toMatchObject({ status: 'failed' });
  });

  it('answers 402 and changes nothing when there are not enough credits', async () => {
    await settle();
    dispatchAdd.mockClear();
    const gaveUp = await seedSms('permanently_failed');
    await setBalance(0);
    try {
      const res = await retry();
      expect(res.status).toBe(402);
      expect(((await res.json()) as { error: string }).error).toContain('Not enough SMS credits');
      expect(await row(gaveUp)).toMatchObject({ status: 'permanently_failed' });
      expect(dispatchAdd).not.toHaveBeenCalled();
    } finally {
      await setBalance(10);
    }
  });

  it('puts the row back when the job cannot be queued', async () => {
    await settle();
    const gaveUp = await seedSms('permanently_failed');
    dispatchAdd.mockRejectedValueOnce(new Error('redis down'));
    expect(await (await retry()).json()).toEqual({ retried: 0 });
    expect(await row(gaveUp)).toMatchObject({ status: 'failed', error: 'The retry could not be started. Try again.' });
  });

  it('refuses a Space Viewer', async () => {
    const viewer = await addTestMember(org, 'smsgivenupviewer', 'space_viewer');
    try {
      expect((await retry(viewer)).status).toBe(403);
    } finally {
      await viewer.remove();
    }
  });
});
