/** The monthly allowance: each seat gets its wallets and the full allowance for the current period, once per period. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { creditLedger, creditTypes, creditWallets, subscriptions, users } from '../db/index.js';
import { allowancePeriod, ensureSeatWallets, resetDueAllowances } from '../services/allowance.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
const NOW = new Date('2026-12-20T10:00:00Z');
const DAY = 24 * 3600 * 1000;
let saved: Array<typeof creditTypes.$inferSelect> = [];
let org: TestOrg;
let member: TestMember;

const walletOf = (userId: string, type: string) =>
  db.query.creditWallets.findFirst({
    where: and(eq(creditWallets.userId, userId), eq(creditWallets.creditType, type)),
  });
const ledgerOf = (userId: string, type: string) =>
  db
    .select()
    .from(creditLedger)
    .innerJoin(creditWallets, eq(creditLedger.walletId, creditWallets.id))
    .where(and(eq(creditWallets.userId, userId), eq(creditLedger.creditType, type)));

async function clearWallets(userId: string) {
  await db.delete(creditWallets).where(eq(creditWallets.userId, userId));
}

beforeAll(async () => {
  saved = await db.select().from(creditTypes);
  await db.update(creditTypes).set({ allowancePerSeatMonthly: 0 });
  await db.update(creditTypes).set({ allowancePerSeatMonthly: 10 }).where(eq(creditTypes.creditType, 'email'));
  await db.update(creditTypes).set({ allowancePerSeatMonthly: 5 }).where(eq(creditTypes.creditType, 'sms'));
  org = await signUpTestOrg('allowance-a');
  member = await addTestMember(org, 'allowance-b', 'space_operator');
  await db.insert(subscriptions).values({
    orgId: org.orgId,
    provider: 'fake',
    interval: 'year',
    seats: 2,
    anchorDay: 15,
    unitPriceCents: 1000,
    periodStart: new Date('2026-01-15T00:00:00Z'),
    periodEnd: new Date('2027-01-15T00:00:00Z'),
  });
});

afterAll(async () => {
  await clearWallets(member.userId);
  await clearWallets(org.userId);
  await member.remove();
  await removeTestOrg(org);
  for (const s of saved) {
    await db
      .update(creditTypes)
      .set({ allowancePerSeatMonthly: s.allowancePerSeatMonthly })
      .where(eq(creditTypes.creditType, s.creditType));
  }
});

beforeEach(async () => {
  await clearWallets(member.userId);
  await clearWallets(org.userId);
  await db.update(users).set({ deactivatedAt: null }).where(eq(users.id, member.userId));
});

describe('the allowance period', () => {
  it('runs from the most recent billing day to the next, in UTC', () => {
    expect(allowancePeriod(15, new Date('2026-12-20T10:00:00Z'))).toEqual({
      start: new Date('2026-12-15T00:00:00Z'),
      end: new Date('2027-01-15T00:00:00Z'),
    });
    expect(allowancePeriod(15, new Date('2026-12-10T10:00:00Z'))).toEqual({
      start: new Date('2026-11-15T00:00:00Z'),
      end: new Date('2026-12-15T00:00:00Z'),
    });
  });

  it('starts a new period at the exact moment the billing day begins', () => {
    expect(allowancePeriod(15, new Date('2026-12-15T00:00:00Z')).start).toEqual(new Date('2026-12-15T00:00:00Z'));
  });

  it('uses the last day of a short month when the billing day does not exist', () => {
    expect(allowancePeriod(31, new Date('2027-02-10T00:00:00Z'))).toEqual({
      start: new Date('2027-01-31T00:00:00Z'),
      end: new Date('2027-02-28T00:00:00Z'),
    });
  });
});

describe('a seat gets its wallets', () => {
  it('has a wallet for every credit type, with the full allowance for the current period', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    const email = await walletOf(member.userId, 'email');
    expect(email?.allowanceBalance).toBe(10);
    expect(email?.allowancePeriodStart).toEqual(new Date('2026-12-15T00:00:00Z'));
    expect(email?.allowancePeriodEnd).toEqual(new Date('2027-01-15T00:00:00Z'));
    expect((await walletOf(member.userId, 'sms'))?.allowanceBalance).toBe(5);
    expect((await walletOf(member.userId, 'ai'))?.allowanceBalance).toBe(0);
    const rows = await ledgerOf(member.userId, 'email');
    expect(rows.map((r) => [r.credit_ledger.reason, r.credit_ledger.amount, r.credit_ledger.bucket])).toEqual([
      ['allowance_reset', 10, 'allowance'],
    ]);
  });

  it('does nothing the second time in the same period', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: new Date(NOW.getTime() + DAY) });
    expect((await walletOf(member.userId, 'email'))?.allowanceBalance).toBe(10);
    expect(await ledgerOf(member.userId, 'email')).toHaveLength(1);
  });

  it('does not start a new period for someone who is not in the organisation any more', async () => {
    await db.update(users).set({ deactivatedAt: NOW }).where(eq(users.id, member.userId));
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    expect(await walletOf(member.userId, 'email')).toBeUndefined();
  });
});

describe('a person who joins', () => {
  it('has their wallets from the moment they sign up', async () => {
    const fresh = await signUpTestOrg('allowance-signup');
    try {
      expect((await walletOf(fresh.userId, 'email'))?.allowanceBalance).toBe(10);
      expect((await walletOf(fresh.userId, 'ai'))?.creditType).toBe('ai');
    } finally {
      await removeTestOrg(fresh);
    }
  });
});

describe('the scheduled reset', () => {
  const nextMonth = new Date('2027-01-16T01:00:00Z');

  it('expires what is left of the allowance and sets the new one, leaving top-ups alone', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    await db
      .update(creditWallets)
      .set({ allowanceBalance: 4, topupBalance: 7 })
      .where(and(eq(creditWallets.userId, member.userId), eq(creditWallets.creditType, 'email')));
    await resetDueAllowances(db, nextMonth);
    const email = await walletOf(member.userId, 'email');
    expect(email?.allowanceBalance).toBe(10);
    expect(email?.topupBalance).toBe(7);
    expect(email?.allowancePeriodStart).toEqual(new Date('2027-01-15T00:00:00Z'));
    expect(email?.allowancePeriodEnd).toEqual(new Date('2027-02-15T00:00:00Z'));
    const reasons = (await ledgerOf(member.userId, 'email')).map((r) => [
      r.credit_ledger.reason,
      r.credit_ledger.amount,
    ]);
    expect(reasons).toHaveLength(3);
    expect(reasons).toEqual(
      expect.arrayContaining([
        ['allowance_reset', 10],
        ['allowance_expiry', -4],
      ]),
    );
  });

  it('does it once per period, even when it runs twice', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    await resetDueAllowances(db, nextMonth);
    const again = await resetDueAllowances(db, new Date(nextMonth.getTime() + 3600_000));
    expect(again.reset).toBe(0);
    expect(await ledgerOf(member.userId, 'email')).toHaveLength(3);
  });

  it('leaves a wallet alone while its period has not ended', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    await resetDueAllowances(db, new Date('2027-01-14T23:59:00Z'));
    expect(await ledgerOf(member.userId, 'email')).toHaveLength(1);
  });

  it('does not reset a person who has been removed', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    await db.update(users).set({ deactivatedAt: NOW }).where(eq(users.id, member.userId));
    await resetDueAllowances(db, nextMonth);
    expect((await walletOf(member.userId, 'email'))?.allowancePeriodEnd).toEqual(new Date('2027-01-15T00:00:00Z'));
  });

  it('starts the allowance of a wallet that exists but never had a period', async () => {
    await db.insert(creditWallets).values(
      ['email', 'sms', 'whatsapp', 'line', 'viber', 'ai'].map((creditType) => ({
        orgId: org.orgId,
        userId: member.userId,
        creditType,
        topupBalance: 3,
      })),
    );
    await resetDueAllowances(db, NOW);
    const email = await walletOf(member.userId, 'email');
    expect(email?.allowanceBalance).toBe(10);
    expect(email?.topupBalance).toBe(3);
    expect(email?.allowancePeriodEnd).toEqual(new Date('2027-01-15T00:00:00Z'));
  });

  it('does not grant a second allowance days later when the billing day changed from the trial', async () => {
    await ensureSeatWallets(db, { orgId: org.orgId, userId: member.userId, now: NOW });
    await db.update(subscriptions).set({ anchorDay: 20 }).where(eq(subscriptions.orgId, org.orgId));
    try {
      await resetDueAllowances(db, new Date('2027-01-15T01:00:00Z'));
      const email = await walletOf(member.userId, 'email');
      expect(email?.allowancePeriodEnd).toEqual(new Date('2027-02-20T00:00:00Z'));
      expect(email?.allowanceBalance).toBe(10);
    } finally {
      await db.update(subscriptions).set({ anchorDay: 15 }).where(eq(subscriptions.orgId, org.orgId));
    }
  });

  it('creates the wallets of a seat that has none', async () => {
    const result = await resetDueAllowances(db, NOW);
    expect(result.created).toBeGreaterThanOrEqual(2);
    expect((await walletOf(member.userId, 'email'))?.allowanceBalance).toBe(10);
    expect((await walletOf(org.userId, 'sms'))?.allowanceBalance).toBe(5);
  });
});
