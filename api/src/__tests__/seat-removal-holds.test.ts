/** Credits set aside for a scheduled send follow it when its payer leaves. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  billingCustomers,
  creditHolds,
  creditLedger,
  creditWallets,
  invoices,
  seatRemovals,
  subscriptions,
  users,
} from '../db/index.js';
import { getWallet, grantCredits, spendCredits } from '../services/credits.js';
import { applyDueRemovals, RemovalError, requestRemoval, type RemovalAnswer } from '../services/seat-removal.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn(), removeRepeatable: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn(async () => 'id') }));

const db = getDb();
const NOW = new Date('2026-12-20T10:00:00Z');
const PERIOD_END = new Date('2027-01-01T00:00:00Z');
let org: TestOrg;
let leaver: TestMember;
let heir: TestMember;

const sms = async (userId: string | null) => (await getWallet(db, org.orgId, userId, 'sms')).topup;
const give = (userId: string, amount: number) =>
  grantCredits(db, { orgId: org.orgId, userId, type: 'sms', bucket: 'topup', amount, reason: 'gift' });

async function scheduledWithHold(held: number) {
  const [a] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'Holiday hours',
      source: 'Hello',
      status: 'scheduled',
      sendAt: new Date('2027-01-05T09:00:00Z'),
      createdBy: leaver.userId,
      payerUserId: leaver.userId,
    })
    .returning();
  await give(leaver.userId, 5);
  await spendCredits(db, {
    orgId: org.orgId,
    userId: leaver.userId,
    type: 'sms',
    amount: held,
    reference: `hold:${a!.id}`,
    reason: 'hold',
  });
  await db.insert(creditHolds).values({
    orgId: org.orgId,
    announcementId: a!.id,
    userId: leaver.userId,
    creditType: 'sms',
    amount: held,
  });
  return a!;
}

const ask = (answers: RemovalAnswer[]) =>
  requestRemoval(db, { orgId: org.orgId, userId: leaver.userId, requestedBy: org.userId, answers, now: NOW });
const heldRows = (announcementId: string) =>
  db
    .select()
    .from(creditHolds)
    .where(and(eq(creditHolds.announcementId, announcementId), eq(creditHolds.status, 'held')));

beforeAll(async () => {
  vi.stubEnv('INTERNAL_JOB_TOKEN', 'x');
  org = await signUpTestOrg('removal-holds-owner');
  leaver = await addTestMember(org, 'removal-holds-leaver', 'space_operator');
  heir = await addTestMember(org, 'removal-holds-heir', 'space_operator');
});

beforeEach(async () => {
  await db.delete(creditHolds).where(eq(creditHolds.orgId, org.orgId));
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(seatRemovals).where(eq(seatRemovals.orgId, org.orgId));
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
  await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
  await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
  await db.update(users).set({ deactivatedAt: null }).where(eq(users.orgId, org.orgId));
  await db.insert(subscriptions).values({
    orgId: org.orgId,
    provider: 'fake',
    interval: 'month',
    seats: 3,
    anchorDay: 1,
    unitPriceCents: 1000,
    periodStart: new Date('2026-12-01T00:00:00Z'),
    periodEnd: PERIOD_END,
  });
});

afterAll(async () => {
  await db.delete(creditHolds).where(eq(creditHolds.orgId, org.orgId));
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(seatRemovals).where(eq(seatRemovals.orgId, org.orgId));
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
  await leaver.remove();
  await heir.remove();
  await removeTestOrg(org);
  vi.unstubAllEnvs();
});

describe('removing a payer who has credits set aside', () => {
  it('moves them to the person who takes the send over', async () => {
    const a = await scheduledWithHold(2);
    await give(heir.userId, 4);
    await ask([{ kind: 'announcement', id: a.id, action: 'reassign', toUserId: heir.userId }]);
    expect(await sms(leaver.userId)).toBe(5);
    expect(await sms(heir.userId)).toBe(2);
    expect((await heldRows(a.id)).map((h) => h.userId)).toEqual([heir.userId]);
  });

  it('refuses when the new person cannot cover them, and changes nothing', async () => {
    const a = await scheduledWithHold(2);
    await give(heir.userId, 1);
    const err = await ask([{ kind: 'announcement', id: a.id, action: 'reassign', toUserId: heir.userId }]).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(RemovalError);
    expect((err as Error).message).toMatch(/SMS credits.*short by 1/i);
    expect(await sms(leaver.userId)).toBe(3);
    expect(await sms(heir.userId)).toBe(1);
    expect(await db.select().from(seatRemovals).where(eq(seatRemovals.orgId, org.orgId))).toHaveLength(0);
  });

  it('gives them back when the send is cancelled', async () => {
    const a = await scheduledWithHold(2);
    await ask([{ kind: 'announcement', id: a.id, action: 'cancel' }]);
    expect(await sms(leaver.userId)).toBe(5);
    expect(await heldRows(a.id)).toHaveLength(0);
  });

  it('moves what is still set aside to whoever asked when the seat closes', async () => {
    await ask([]);
    const a = await scheduledWithHold(2);
    await give(org.userId, 4);
    await applyDueRemovals(db, PERIOD_END, org.orgId);
    expect((await heldRows(a.id)).map((h) => h.userId)).toEqual([org.userId]);
    expect(await sms(org.userId)).toBe(2);
    expect(await sms(null)).toBe(5);
  });
});
