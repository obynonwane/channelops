/**
 * The worker's wallet logic against a real Postgres. Runs only when WORKER_TEST_DATABASE_URL points at a throwaway
 * local database that has the api migrations applied (the worker has no migrations of its own).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, creditLedger, creditWallets, orgs, users } from '../db/index.js';
import { refundCredits, spendCredits } from '../lib/credit-wallet.js';

const url = process.env['WORKER_TEST_DATABASE_URL'];
const run = url && /localhost|127\.0\.0\.1/.test(url) ? describe : describe.skip;

run('worker wallet spend and refund', () => {
  const db = createDb(url ?? 'postgres://unused');
  const suffix = Math.random().toString(36).slice(2, 8);
  let orgId = '';
  let userId = '';
  const owner = () => ({ orgId, userId, type: 'email' });

  beforeAll(async () => {
    const [org] = await db
      .insert(orgs)
      .values({ slug: `wallet-${suffix}`, name: 'Wallet test' })
      .returning();
    orgId = org!.id;
    const [user] = await db
      .insert(users)
      .values({ orgId, email: `wallet-${suffix}@example.com`, name: 'Pat Payer' })
      .returning();
    userId = user!.id;
    await db.insert(creditWallets).values({ orgId, userId, creditType: 'email', allowanceBalance: 2, topupBalance: 3 });
  });

  afterAll(async () => {
    await db.delete(creditLedger).where(eq(creditLedger.orgId, orgId));
    await db.delete(creditWallets).where(eq(creditWallets.orgId, orgId));
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(orgs).where(eq(orgs.id, orgId));
  });

  const balances = async () => {
    const w = await db.query.creditWallets.findFirst({ where: eq(creditWallets.userId, userId) });
    return { allowance: w!.allowanceBalance, topup: w!.topupBalance };
  };

  it('spends the allowance first, then top-ups, and writes one ledger row per bucket', async () => {
    expect(await spendCredits(db, { ...owner(), amount: 3, reference: 'a' })).toEqual({ ok: true });
    expect(await balances()).toEqual({ allowance: 0, topup: 2 });
    const rows = await db.query.creditLedger.findMany({ where: eq(creditLedger.reference, 'a') });
    expect(rows.map((r) => [r.bucket, r.amount]).sort()).toEqual([
      ['allowance', -2],
      ['topup', -1],
    ]);
  });

  it('charges a reference once, so a retried job is not paid for twice', async () => {
    await spendCredits(db, { ...owner(), amount: 1, reference: 'b' });
    await spendCredits(db, { ...owner(), amount: 1, reference: 'b' });
    expect(await balances()).toEqual({ allowance: 0, topup: 1 });
  });

  it('changes nothing and reports the shortfall when the wallet cannot cover it', async () => {
    expect(await spendCredits(db, { ...owner(), amount: 5, reference: 'c' })).toEqual({
      ok: false,
      shortBy: 4,
      balance: 1,
    });
    expect(await balances()).toEqual({ allowance: 0, topup: 1 });
  });

  it('refunds to the buckets the credits came from, once', async () => {
    await refundCredits(db, { ...owner(), reference: 'a' });
    await refundCredits(db, { ...owner(), reference: 'a' });
    expect(await balances()).toEqual({ allowance: 2, topup: 2 });
  });
});
