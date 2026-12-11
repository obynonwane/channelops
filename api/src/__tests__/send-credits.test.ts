import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  channelSpaceAssignments,
  channels,
  creditLedger,
  creditWallets,
  deliveryLog,
  platformConnections,
  systemSettings,
  variants,
} from '../db/index.js';

vi.mock('../services/dispatcher.js', () => ({ dispatchAnnouncement: vi.fn().mockResolvedValue('job-1') }));

const { approveAndSend, testSendAnnouncement } = await import('../services/announcement.js');
const { grantCredits, getWallet } = await import('../services/credits.js');
const { addTestMember, removeTestOrg, signUpTestOrg } = await import('./helpers/test-org.js');
import type { TestMember, TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let member: TestMember;
let smsConnId = '';
let emailConnId = '';
let savedSetting: string | undefined;

const setEnforced = async (on: boolean) => {
  await db
    .insert(systemSettings)
    .values({ key: 'credits_enforced', value: String(on), description: 'test' })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: String(on) } });
};

async function addChannel(platform: 'sms' | 'email', env: 'live' | 'test', externalId: string, connId: string) {
  const [ch] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connId, platform, externalId, name: externalId, env })
    .returning();
  await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId: org.spaceId, assignedBy: org.userId });
  return ch!;
}

async function newAnnouncement(payerUserId?: string) {
  const [a] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'Credits',
      source: 'Hello',
      createdBy: org.userId,
      ...(payerUserId && { payerUserId }),
    })
    .returning();
  return a!;
}

beforeAll(async () => {
  const saved = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'credits_enforced') });
  savedSetting = saved?.value;
  org = await signUpTestOrg('send-credits');
  member = await addTestMember(org, 'send-credits-payer', 'space_operator');
  const [sms] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'sms', name: 'sms', meta: {} })
    .returning();
  smsConnId = sms!.id;
  const [email] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'email', name: 'email', meta: {} })
    .returning();
  emailConnId = email!.id;
});

const deleteOwnDeliveries = () =>
  db
    .delete(deliveryLog)
    .where(
      inArray(
        deliveryLog.announcementId,
        db.select({ id: announcements.id }).from(announcements).where(eq(announcements.orgId, org.orgId)),
      ),
    );

beforeEach(async () => {
  await setEnforced(false);
  await deleteOwnDeliveries();
});

afterEach(async () => {
  await deleteOwnDeliveries();
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.assignedBy, org.userId));
  await db.delete(channels).where(eq(channels.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
});

afterAll(async () => {
  if (savedSetting === undefined) await db.delete(systemSettings).where(eq(systemSettings.key, 'credits_enforced'));
  else await setEnforcedRaw(savedSetting);
  await member.remove();
  await removeTestOrg(org);
});

const setEnforcedRaw = (value: string) =>
  db.update(systemSettings).set({ value }).where(eq(systemSettings.key, 'credits_enforced'));

describe('when credits are not switched on', () => {
  it('leaves the wallet alone and applies the old balance check instead', async () => {
    await addChannel('sms', 'live', '+14155550100', smsConnId);
    const a = await newAnnouncement();
    const err = await approveAndSend(db, a.id, org.orgId, org.userId).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/Insufficient SMS credits/);
    expect((err as Error).message).not.toMatch(/Not enough/);
  });
});

describe('when credits are switched on', () => {
  beforeEach(() => setEnforced(true));

  it('refuses a send the payer cannot pay for, names the type, the shortfall and the payer, and changes nothing', async () => {
    await addChannel('sms', 'live', '+14155550100', smsConnId);
    await addChannel('sms', 'live', '+14155550101', smsConnId);
    const a = await newAnnouncement();
    await expect(approveAndSend(db, a.id, org.orgId, org.userId)).rejects.toThrow(/SMS credits.*short by 2/i);
    await expect(approveAndSend(db, a.id, org.orgId, org.userId)).rejects.toThrow(/send-credits/);
    const row = await db.query.announcements.findFirst({ where: eq(announcements.id, a.id) });
    expect(row?.status).toBe('draft');
  });

  it('accepts a send the payer can pay for, and spends nothing yet (the worker spends per message)', async () => {
    await addChannel('sms', 'live', '+14155550100', smsConnId);
    await grantCredits(db, {
      orgId: org.orgId,
      userId: org.userId,
      type: 'sms',
      bucket: 'topup',
      amount: 1,
      reason: 'gift',
    });
    const a = await newAnnouncement();
    expect((await approveAndSend(db, a.id, org.orgId, org.userId)).status).toBe('sending');
    expect((await getWallet(db, org.orgId, org.userId, 'sms')).topup).toBe(1);
  });

  it('checks the payer on the announcement, not the person who pressed send', async () => {
    await addChannel('sms', 'live', '+14155550100', smsConnId);
    await grantCredits(db, {
      orgId: org.orgId,
      userId: member.userId,
      type: 'sms',
      bucket: 'topup',
      amount: 1,
      reason: 'gift',
    });
    const a = await newAnnouncement(member.userId);
    expect((await approveAndSend(db, a.id, org.orgId, org.userId)).status).toBe('sending');
  });

  it('does not charge an SMS channel that uses the customer’s own Twilio account', async () => {
    await db
      .update(platformConnections)
      .set({ meta: { accountSid: 'AC123' } })
      .where(eq(platformConnections.id, smsConnId));
    await addChannel('sms', 'live', '+14155550100', smsConnId);
    const a = await newAnnouncement();
    expect((await approveAndSend(db, a.id, org.orgId, org.userId)).status).toBe('sending');
    await db.update(platformConnections).set({ meta: {} }).where(eq(platformConnections.id, smsConnId));
  });

  it('charges email in email credits', async () => {
    await addChannel('email', 'live', 'partner@example.com', emailConnId);
    const a = await newAnnouncement();
    await expect(approveAndSend(db, a.id, org.orgId, org.userId)).rejects.toThrow(/email credits.*short by 1/i);
  });

  it('applies to test sends too, because they cost the same', async () => {
    await addChannel('sms', 'test', '+14155550102', smsConnId);
    const a = await newAnnouncement();
    await db.insert(variants).values({ announcementId: a.id, platform: 'sms', payload: { title: 't', text: 'x' } });
    await expect(testSendAnnouncement(db, a.id, org.orgId)).rejects.toThrow(/SMS credits.*short by 1/i);
  });
});
