import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  channelSpaceAssignments,
  channels,
  creditHolds,
  creditLedger,
  creditWallets,
  deliveryLog,
  platformConnections,
  systemSettings,
} from '../db/index.js';

vi.mock('../services/dispatcher.js', () => ({
  dispatchAnnouncement: vi.fn().mockResolvedValue('job-1'),
  removeScheduledJob: vi.fn().mockResolvedValue(undefined),
}));

const { approveAndSend, cancelAnnouncement } = await import('../services/announcement.js');
const { grantCredits, getWallet } = await import('../services/credits.js');
const { moveHolds, releaseHolds, releaseOrphanedHolds } = await import('../services/credit-holds.js');
const { addTestMember, removeTestOrg, signUpTestOrg } = await import('./helpers/test-org.js');
import type { TestMember, TestOrg } from './helpers/test-org.js';

const db = getDb();
const DAY = 24 * 3600 * 1000;
let org: TestOrg;
let other: TestMember;
let smsConnId = '';
let emailConnId = '';
let savedSetting: string | undefined;

const setEnforced = (value: string) =>
  db
    .insert(systemSettings)
    .values({ key: 'credits_enforced', value, description: 'test' })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });

async function addChannel(platform: 'sms' | 'email', externalId: string, connId: string) {
  const [ch] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connId, platform, externalId, name: externalId, env: 'live' })
    .returning();
  await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId: org.spaceId, assignedBy: org.userId });
}

async function newAnnouncement(sendAt: Date | null) {
  const [a] = await db
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId: org.spaceId, title: 'Hold', source: 'Hello', createdBy: org.userId, sendAt })
    .returning();
  return a!;
}

const give = (userId: string, amount: number, type: 'sms' | 'email' = 'sms') =>
  grantCredits(db, { orgId: org.orgId, userId, type, bucket: 'topup', amount, reason: 'gift' });

const sms = async (userId: string) => (await getWallet(db, org.orgId, userId, 'sms')).topup;
const holdsOf = (id: string) => db.select().from(creditHolds).where(eq(creditHolds.announcementId, id));
const ledgerReasons = async () =>
  (await db.select().from(creditLedger).where(eq(creditLedger.orgId, org.orgId))).map((r) => r.reason);

async function schedule(credits: number) {
  await addChannel('sms', '+14155550100', smsConnId);
  await addChannel('sms', '+14155550101', smsConnId);
  await give(org.userId, credits);
  const a = await newAnnouncement(new Date(Date.now() + DAY));
  await approveAndSend(db, a.id, org.orgId, org.userId);
  return a;
}

beforeAll(async () => {
  savedSetting = (await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'credits_enforced') }))
    ?.value;
  org = await signUpTestOrg('credit-holds');
  other = await addTestMember(org, 'credit-holds-other', 'space_operator');
  const connection = (platform: 'sms' | 'email') =>
    db.insert(platformConnections).values({ orgId: org.orgId, platform, name: platform, meta: {} }).returning();
  smsConnId = (await connection('sms'))[0]!.id;
  emailConnId = (await connection('email'))[0]!.id;
});

beforeEach(() => setEnforced('true'));

afterEach(async () => {
  await db
    .delete(deliveryLog)
    .where(
      inArray(
        deliveryLog.announcementId,
        db.select({ id: announcements.id }).from(announcements).where(eq(announcements.orgId, org.orgId)),
      ),
    );
  await db.delete(creditHolds).where(eq(creditHolds.orgId, org.orgId));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.assignedBy, org.userId));
  await db.delete(channels).where(eq(channels.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
});

afterAll(async () => {
  if (savedSetting === undefined) await db.delete(systemSettings).where(eq(systemSettings.key, 'credits_enforced'));
  else await setEnforced(savedSetting);
  await other.remove();
  await removeTestOrg(org);
});

describe('scheduling a send', () => {
  it('sets the credits aside, one record for the announcement and the payer', async () => {
    const a = await schedule(5);
    expect(await sms(org.userId)).toBe(3);
    const holds = await holdsOf(a.id);
    expect(holds).toHaveLength(1);
    expect(holds[0]).toMatchObject({ creditType: 'sms', amount: 2, status: 'held', userId: org.userId });
    expect(await ledgerReasons()).toContain('hold');
  });

  it('refuses a send the payer cannot cover and sets nothing aside', async () => {
    await addChannel('sms', '+14155550100', smsConnId);
    await addChannel('sms', '+14155550101', smsConnId);
    await give(org.userId, 1);
    const a = await newAnnouncement(new Date(Date.now() + DAY));
    await expect(approveAndSend(db, a.id, org.orgId, org.userId)).rejects.toThrow(/SMS credits.*short by 1/i);
    expect(await sms(org.userId)).toBe(1);
    expect(await holdsOf(a.id)).toHaveLength(0);
  });

  it('does not set aside email credits, only SMS and WhatsApp', async () => {
    await addChannel('email', 'partner@example.com', emailConnId);
    await give(org.userId, 3, 'email');
    const a = await newAnnouncement(new Date(Date.now() + DAY));
    await approveAndSend(db, a.id, org.orgId, org.userId);
    expect(await holdsOf(a.id)).toHaveLength(0);
    expect((await getWallet(db, org.orgId, org.userId, 'email')).topup).toBe(3);
  });

  it('sets nothing aside for a send that goes out now', async () => {
    await addChannel('sms', '+14155550100', smsConnId);
    await give(org.userId, 3);
    const a = await newAnnouncement(null);
    await approveAndSend(db, a.id, org.orgId, org.userId);
    expect(await holdsOf(a.id)).toHaveLength(0);
    expect(await sms(org.userId)).toBe(3);
  });
});

describe('letting the credits go', () => {
  it('gives them back when the send is cancelled', async () => {
    const a = await schedule(5);
    await cancelAnnouncement(db, a.id, org.orgId);
    expect(await sms(org.userId)).toBe(5);
    expect((await holdsOf(a.id))[0]?.status).toBe('released');
    expect(await ledgerReasons()).toContain('hold_release');
  });

  it('gives them back once, however often it is asked', async () => {
    const a = await schedule(5);
    await releaseHolds(db, org.orgId, a.id);
    await releaseHolds(db, org.orgId, a.id);
    expect(await sms(org.userId)).toBe(5);
  });

  it('gives back credits held for a send that is no longer scheduled', async () => {
    const a = await schedule(5);
    await db.update(announcements).set({ status: 'cancelled' }).where(eq(announcements.id, a.id));
    expect(await releaseOrphanedHolds(db, new Date(Date.now() + DAY))).toBeGreaterThanOrEqual(1);
    expect(await sms(org.userId)).toBe(5);
  });

  it('leaves the credits of a send that is still scheduled', async () => {
    const a = await schedule(5);
    await releaseOrphanedHolds(db, new Date(Date.now() + DAY));
    expect(await sms(org.userId)).toBe(3);
    expect((await holdsOf(a.id))[0]?.status).toBe('held');
  });
});

describe('safety net', () => {
  it('leaves a fresh hold alone even when its announcement is not scheduled yet', async () => {
    const a = await schedule(5);
    await db.update(announcements).set({ status: 'draft' }).where(eq(announcements.id, a.id));
    await releaseOrphanedHolds(db);
    expect(await sms(org.userId)).toBe(3);
  });

  it('sets nothing aside for a send that goes out at each partner local time, which is paid for later', async () => {
    await addChannel('sms', '+14155550100', smsConnId);
    await give(org.userId, 3);
    const a = await newAnnouncement(new Date(Date.now() + DAY));
    await db.update(announcements).set({ localTimeSend: true }).where(eq(announcements.id, a.id));
    await approveAndSend(db, a.id, org.orgId, org.userId);
    expect(await holdsOf(a.id)).toHaveLength(0);
    expect(await sms(org.userId)).toBe(3);
  });
});

describe('giving the send to someone else', () => {
  it('moves the credits from the old payer to the new one', async () => {
    const a = await schedule(5);
    await give(other.userId, 4);
    await moveHolds(db, { orgId: org.orgId, announcementId: a.id, toUserId: other.userId });
    expect(await sms(org.userId)).toBe(5);
    expect(await sms(other.userId)).toBe(2);
    const held = (await holdsOf(a.id)).filter((h) => h.status === 'held');
    expect(held).toHaveLength(1);
    expect(held[0]?.userId).toBe(other.userId);
  });

  it('refuses when the new payer cannot cover it and leaves the old hold alone', async () => {
    const a = await schedule(5);
    await give(other.userId, 1);
    await expect(moveHolds(db, { orgId: org.orgId, announcementId: a.id, toUserId: other.userId })).rejects.toThrow(
      /SMS credits.*short by 1/i,
    );
    expect(await sms(org.userId)).toBe(3);
    expect(await sms(other.userId)).toBe(1);
    expect(
      await db
        .select()
        .from(creditHolds)
        .where(and(eq(creditHolds.announcementId, a.id), eq(creditHolds.status, 'held'))),
    ).toHaveLength(1);
  });
});
