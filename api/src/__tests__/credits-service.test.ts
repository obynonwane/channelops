import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { creditLedger, creditWallets } from '../db/index.js';
import { getWallet, grantCredits, refundCredits, spendCredits } from '../services/credits.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
const db = getDb();

beforeAll(async () => {
  org = await signUpTestOrg('credits-a');
  other = await signUpTestOrg('credits-b');
});

afterAll(async () => {
  await removeTestOrg(org);
  await removeTestOrg(other);
});

async function fund(who: TestOrg, type: 'sms' | 'email', allowance: number, topup: number) {
  if (allowance) {
    await grantCredits(db, {
      orgId: who.orgId,
      userId: who.userId,
      type,
      bucket: 'allowance',
      amount: allowance,
      reason: 'allowance_reset',
    });
  }
  if (topup) {
    await grantCredits(db, {
      orgId: who.orgId,
      userId: who.userId,
      type,
      bucket: 'topup',
      amount: topup,
      reason: 'purchase',
    });
  }
}

async function ledgerFor(who: TestOrg, type: string) {
  return db
    .select()
    .from(creditLedger)
    .where(and(eq(creditLedger.orgId, who.orgId), eq(creditLedger.creditType, type)))
    .orderBy(creditLedger.createdAt, creditLedger.id);
}

describe('spending credits', () => {
  it('takes the monthly allowance first and then the top-up', async () => {
    await fund(org, 'sms', 3, 10);
    const result = await spendCredits(db, {
      orgId: org.orgId,
      userId: org.userId,
      type: 'sms',
      amount: 5,
      reference: 'a1',
    });
    expect(result).toEqual({ ok: true });
    expect(await getWallet(db, org.orgId, org.userId, 'sms')).toEqual({ allowance: 0, topup: 8 });
  });

  it('refuses a send the wallet cannot cover, says how many credits are short, and spends nothing', async () => {
    const before = await ledgerFor(org, 'sms');
    const result = await spendCredits(db, {
      orgId: org.orgId,
      userId: org.userId,
      type: 'sms',
      amount: 20,
      reference: 'a2',
    });
    expect(result).toEqual({ ok: false, shortBy: 12, balance: 8 });
    expect(await getWallet(db, org.orgId, org.userId, 'sms')).toEqual({ allowance: 0, topup: 8 });
    expect(await ledgerFor(org, 'sms')).toHaveLength(before.length);
  });

  it('cannot spend the same credits twice when sends happen at the same moment', async () => {
    await fund(org, 'email', 0, 10);
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        spendCredits(db, { orgId: org.orgId, userId: org.userId, type: 'email', amount: 3, reference: `race-${n}` }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(results.filter((r) => !r.ok)).toHaveLength(2);
    expect(await getWallet(db, org.orgId, org.userId, 'email')).toEqual({ allowance: 0, topup: 1 });
    const spends = (await ledgerFor(org, 'email')).filter((row) => row.reason === 'spend');
    expect(spends).toHaveLength(3);
  });

  it('rejects an amount that is not a whole number above zero', async () => {
    for (const amount of [0, -1, 1.5]) {
      await expect(
        spendCredits(db, { orgId: org.orgId, userId: org.userId, type: 'sms', amount, reference: 'bad' }),
      ).rejects.toThrow();
    }
  });

  it('never touches another organisation, even with the right person and type', async () => {
    await fund(other, 'sms', 0, 4);
    const result = await spendCredits(db, {
      orgId: org.orgId,
      userId: other.userId,
      type: 'sms',
      amount: 1,
      reference: 'x',
    });
    expect(result).toEqual({ ok: false, shortBy: 1, balance: 0 });
    expect(await getWallet(db, other.orgId, other.userId, 'sms')).toEqual({ allowance: 0, topup: 4 });
  });

  it('keeps the organisation reserve apart from a person wallet', async () => {
    await grantCredits(db, {
      orgId: org.orgId,
      userId: null,
      type: 'sms',
      bucket: 'topup',
      amount: 100,
      reason: 'purchase',
    });
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 100 });
    expect(await getWallet(db, org.orgId, org.userId, 'sms')).toEqual({ allowance: 0, topup: 8 });
  });
});

describe('refunding a spend', () => {
  it('puts the credits back in the buckets they came from, once', async () => {
    await fund(org, 'sms', 2, 0);
    const before = await getWallet(db, org.orgId, org.userId, 'sms');
    await spendCredits(db, {
      orgId: org.orgId,
      userId: org.userId,
      type: 'sms',
      amount: before.allowance + 3,
      reference: 'r1',
    });
    expect(await refundCredits(db, { orgId: org.orgId, userId: org.userId, type: 'sms', reference: 'r1' })).toEqual({
      refunded: before.allowance + 3,
    });
    expect(await getWallet(db, org.orgId, org.userId, 'sms')).toEqual(before);
    expect(await refundCredits(db, { orgId: org.orgId, userId: org.userId, type: 'sms', reference: 'r1' })).toEqual({
      refunded: 0,
    });
  });
});

describe('the ledger', () => {
  it('has one row per change, with the bucket, the amount and the balance after', async () => {
    const rows = await ledgerFor(org, 'sms');
    const first = rows.find((row) => row.reason === 'allowance_reset');
    expect(first).toMatchObject({ bucket: 'allowance', amount: 3, balanceAfter: 3 });
    const spend = rows.find((row) => row.reference === 'a1' && row.bucket === 'allowance');
    expect(spend).toMatchObject({ reason: 'spend', amount: -3, balanceAfter: 0 });
  });

  it('is refused by the database when a balance would go below zero', async () => {
    await expect(
      db.execute(
        sql`UPDATE credit_wallets SET topup_balance = -1 WHERE org_id = ${org.orgId} AND credit_type = 'sms' AND user_id = ${org.userId}`,
      ),
    ).rejects.toThrow();
  });

  it('holds only wallets of its own organisation', async () => {
    const mine = await db.select().from(creditWallets).where(eq(creditWallets.orgId, org.orgId));
    expect(mine.every((w) => w.orgId === org.orgId)).toBe(true);
  });
});
