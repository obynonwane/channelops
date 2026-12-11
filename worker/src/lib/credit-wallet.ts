import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { creditLedger, creditWallets, type createDb } from '../db/index.js';

type Db = ReturnType<typeof createDb>;
type Wallet = typeof creditWallets.$inferSelect;
type Bucket = 'allowance' | 'topup';
/** `userId` null is the team's shared credits. */
type Owner = { orgId: string; userId: string | null; type: string };
type Reader = Pick<Db, 'select'>;

export type SpendResult = { ok: true } | { ok: false; shortBy: number; balance: number };

const ownerMatch = (o: Owner) =>
  and(
    eq(creditWallets.orgId, o.orgId),
    o.userId === null ? isNull(creditWallets.userId) : eq(creditWallets.userId, o.userId),
    eq(creditWallets.creditType, o.type),
  );

const samePeriod = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

async function outstanding(tx: Reader, wallet: Wallet, reference: string) {
  const rows = await tx
    .select({
      bucket: creditLedger.bucket,
      periodEnd: creditLedger.allowancePeriodEnd,
      net: sql<number>`coalesce(sum(${creditLedger.amount}), 0)::int`,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.orgId, wallet.orgId),
        eq(creditLedger.walletId, wallet.id),
        eq(creditLedger.reference, reference),
        inArray(creditLedger.reason, ['spend', 'refund', 'hold', 'hold_release']),
      ),
    )
    .groupBy(creditLedger.bucket, creditLedger.allowancePeriodEnd);
  return rows
    .filter((r) => (r.bucket === 'allowance' || r.bucket === 'topup') && r.net < 0)
    .map((r) => ({ bucket: r.bucket as Bucket, periodEnd: r.periodEnd, outstanding: -r.net }));
}

type Change = { bucket: Bucket; amount: number; after: number; periodEnd: Date | null };

const ledgerRow = (wallet: Wallet, change: Change, reason: string, reference: string) => ({
  orgId: wallet.orgId,
  walletId: wallet.id,
  creditType: wallet.creditType,
  bucket: change.bucket,
  amount: change.amount,
  balanceAfter: change.after,
  reason,
  reference,
  allowancePeriodEnd: change.periodEnd,
});

async function lock(tx: Reader, owner: Owner): Promise<Wallet | undefined> {
  const [wallet] = await tx.select().from(creditWallets).where(ownerMatch(owner)).for('update').limit(1);
  return wallet;
}

async function saveBalances(tx: Pick<Db, 'update'>, wallet: Wallet, after: { allowance: number; topup: number }) {
  await tx
    .update(creditWallets)
    .set({ allowanceBalance: after.allowance, topupBalance: after.topup, updatedAt: new Date() })
    .where(and(eq(creditWallets.id, wallet.id), eq(creditWallets.orgId, wallet.orgId)));
}

/** Spends from the monthly allowance first, then top-ups. A reference that is already paid and not refunded is not charged twice. */
export async function spendCredits(db: Db, owner: Owner & { amount: number; reference: string }): Promise<SpendResult> {
  return db.transaction(async (tx) => {
    const wallet = await lock(tx, owner);
    if (wallet && (await outstanding(tx, wallet, owner.reference)).length > 0) return { ok: true };
    const balance = wallet ? wallet.allowanceBalance + wallet.topupBalance : 0;
    if (!wallet || balance < owner.amount) return { ok: false, shortBy: owner.amount - balance, balance };
    const fromAllowance = Math.min(wallet.allowanceBalance, owner.amount);
    const fromTopup = owner.amount - fromAllowance;
    const after = { allowance: wallet.allowanceBalance - fromAllowance, topup: wallet.topupBalance - fromTopup };
    await saveBalances(tx, wallet, after);
    const rows = [];
    if (fromAllowance > 0) {
      const change = {
        bucket: 'allowance' as const,
        amount: -fromAllowance,
        after: after.allowance,
        periodEnd: wallet.allowancePeriodEnd,
      };
      rows.push(ledgerRow(wallet, change, 'spend', owner.reference));
    }
    if (fromTopup > 0) {
      const change = { bucket: 'topup' as const, amount: -fromTopup, after: after.topup, periodEnd: null };
      rows.push(ledgerRow(wallet, change, 'spend', owner.reference));
    }
    await tx.insert(creditLedger).values(rows);
    return { ok: true };
  });
}

/** Returns what a reference spent, to the buckets it came from. Allowance credits from an earlier period have expired and stay spent. */
export async function refundCredits(
  db: Db,
  owner: Owner & { reference: string; reason?: 'refund' | 'hold_release' },
): Promise<void> {
  await db.transaction(async (tx) => {
    const wallet = await lock(tx, owner);
    if (!wallet) return;
    const groups = await outstanding(tx, wallet, owner.reference);
    const back = groups.filter((g) => g.bucket === 'topup' || samePeriod(g.periodEnd, wallet.allowancePeriodEnd));
    if (back.length === 0) return;
    const after = { allowance: wallet.allowanceBalance, topup: wallet.topupBalance };
    const rows = back.map((g) => {
      after[g.bucket] += g.outstanding;
      return ledgerRow(
        wallet,
        { bucket: g.bucket, amount: g.outstanding, after: after[g.bucket], periodEnd: g.periodEnd },
        owner.reason ?? 'refund',
        owner.reference,
      );
    });
    await saveBalances(tx, wallet, after);
    await tx.insert(creditLedger).values(rows);
  });
}
