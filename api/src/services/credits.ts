import type { Db } from '../db/index.js';
import { CREDIT_TYPES, type CreditBucket, type CreditReason, type CreditType } from '../lib/credit-types.js';
import { appendLedgerRows, outstandingSpendGroups, type LedgerRow } from '../repositories/credit-ledger.js';
import {
  findWallet,
  listWalletsForOwner,
  lockOrCreateWallet,
  lockWallet,
  setAllowancePeriod,
  setWalletBalances,
  type CreditWallet,
  type Tx,
} from '../repositories/credit-wallets.js';

export type SpendResult = { ok: true } | { ok: false; shortBy: number; balance: number };

type Owner = { orgId: string; userId: string | null; type: CreditType };

function assertWholeAmount(amount: number): void {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Credit amount must be a whole number above zero');
}

function ledgerRow(
  wallet: CreditWallet,
  change: { bucket: CreditBucket; amount: number; after: number; periodEnd?: Date | null },
  why: { reason: CreditReason; reference?: string; actorUserId?: string },
): LedgerRow {
  return {
    orgId: wallet.orgId,
    walletId: wallet.id,
    creditType: wallet.creditType,
    bucket: change.bucket,
    amount: change.amount,
    balanceAfter: change.after,
    reason: why.reason,
    reference: why.reference ?? null,
    actorUserId: why.actorUserId ?? null,
    allowancePeriodEnd: change.periodEnd ?? null,
  };
}

export async function getWallet(
  db: Db,
  orgId: string,
  userId: string | null,
  type: CreditType,
): Promise<{ allowance: number; topup: number }> {
  const wallet = await findWallet(db, { orgId, userId, type });
  return { allowance: wallet?.allowanceBalance ?? 0, topup: wallet?.topupBalance ?? 0 };
}

export type WalletSummary = { type: CreditType; allowance: number; topup: number };

/** One entry per credit type for a person (or the organisation reserve when userId is null), with zeros for unused types. */
export async function listWallets(db: Db, orgId: string, userId: string | null): Promise<WalletSummary[]> {
  const wallets = await listWalletsForOwner(db, orgId, userId);
  return CREDIT_TYPES.map((type) => {
    const wallet = wallets.find((w) => w.creditType === type);
    return { type, allowance: wallet?.allowanceBalance ?? 0, topup: wallet?.topupBalance ?? 0 };
  });
}

export type GrantOptions = Owner & {
  bucket: CreditBucket;
  amount: number;
  reason: CreditReason;
  actorUserId?: string;
  reference?: string;
};

/** Adds credits to one bucket of a wallet (the organisation reserve when userId is null) and returns that bucket's new balance. */
export async function grantCredits(db: Db | Tx, options: GrantOptions): Promise<number> {
  assertWholeAmount(options.amount);
  if (options.userId === null && options.bucket === 'allowance') {
    throw new Error('The organisation reserve holds top-up credits only');
  }
  return db.transaction(async (tx) => {
    const wallet = await lockOrCreateWallet(tx, options);
    const balances = { allowance: wallet.allowanceBalance, topup: wallet.topupBalance };
    balances[options.bucket] += options.amount;
    await setWalletBalances(tx, { orgId: wallet.orgId, walletId: wallet.id }, balances);
    await appendLedgerRows(tx, [
      ledgerRow(wallet, { bucket: options.bucket, amount: options.amount, after: balances[options.bucket] }, options),
    ]);
    return balances[options.bucket];
  });
}

export type SpendOptions = Owner & { amount: number; reference: string; reason?: 'spend' | 'hold' };

/**
 * Spends from the monthly allowance first, then top-ups. Nothing changes when the wallet cannot cover the amount.
 * A reference that already has credits spent and not refunded is treated as paid, so a retried send is not charged twice.
 */
export async function spendCredits(db: Db | Tx, options: SpendOptions): Promise<SpendResult> {
  assertWholeAmount(options.amount);
  return db.transaction(async (tx) => {
    const wallet = await lockWallet(tx, options);
    if (wallet && (await alreadyPaid(tx, wallet, options.reference))) return { ok: true };
    const balance = wallet ? wallet.allowanceBalance + wallet.topupBalance : 0;
    if (!wallet || balance < options.amount) {
      return { ok: false, shortBy: options.amount - balance, balance };
    }
    const fromAllowance = Math.min(wallet.allowanceBalance, options.amount);
    const fromTopup = options.amount - fromAllowance;
    const after = { allowance: wallet.allowanceBalance - fromAllowance, topup: wallet.topupBalance - fromTopup };
    await setWalletBalances(tx, { orgId: wallet.orgId, walletId: wallet.id }, after);
    await appendLedgerRows(
      tx,
      spendRows(wallet, { fromAllowance, fromTopup, after }, options.reference, options.reason ?? 'spend'),
    );
    return { ok: true };
  });
}

/**
 * Takes credits for something that has already happened and must not be refused (a received reply). The allowance is used
 * first; the rest comes off the top-up balance, which may go below zero until the next purchase or gift settles it.
 * A second call for the same reference takes nothing.
 */
export async function chargeCreditsAllowingDebt(db: Db | Tx, options: SpendOptions): Promise<void> {
  assertWholeAmount(options.amount);
  await db.transaction(async (tx) => {
    const wallet = await lockOrCreateWallet(tx, options);
    if (await alreadyPaid(tx, wallet, options.reference)) return;
    const fromAllowance = Math.min(wallet.allowanceBalance, options.amount);
    const fromTopup = options.amount - fromAllowance;
    const after = { allowance: wallet.allowanceBalance - fromAllowance, topup: wallet.topupBalance - fromTopup };
    await setWalletBalances(tx, { orgId: wallet.orgId, walletId: wallet.id }, after);
    await appendLedgerRows(tx, spendRows(wallet, { fromAllowance, fromTopup, after }, options.reference, 'spend'));
  });
}

async function alreadyPaid(tx: Tx, wallet: CreditWallet, reference: string): Promise<boolean> {
  const groups = await outstandingSpendGroups(tx, { orgId: wallet.orgId, walletId: wallet.id, reference });
  return groups.length > 0;
}

function spendRows(
  wallet: CreditWallet,
  spent: { fromAllowance: number; fromTopup: number; after: { allowance: number; topup: number } },
  reference: string,
  reason: 'spend' | 'hold',
): LedgerRow[] {
  const why = { reason, reference };
  const rows: LedgerRow[] = [];
  if (spent.fromAllowance > 0) {
    const change = {
      bucket: 'allowance' as const,
      amount: -spent.fromAllowance,
      after: spent.after.allowance,
      periodEnd: wallet.allowancePeriodEnd,
    };
    rows.push(ledgerRow(wallet, change, why));
  }
  if (spent.fromTopup > 0) {
    rows.push(ledgerRow(wallet, { bucket: 'topup', amount: -spent.fromTopup, after: spent.after.topup }, why));
  }
  return rows;
}

export type RefundOptions = Owner & { reference: string; reason?: 'refund' | 'hold_release' };

/**
 * Returns what a reference spent, to the buckets it came from. A second refund for the same reference returns nothing.
 * Allowance credits spent in an earlier period have expired and are not returned.
 */
export async function refundCredits(db: Db | Tx, options: RefundOptions): Promise<{ refunded: number }> {
  return db.transaction(async (tx) => {
    const wallet = await lockWallet(tx, options);
    if (!wallet) return { refunded: 0 };
    const groups = await outstandingSpendGroups(tx, {
      orgId: options.orgId,
      walletId: wallet.id,
      reference: options.reference,
    });
    const back = groups.filter(
      (group) => group.bucket === 'topup' || samePeriod(group.periodEnd, wallet.allowancePeriodEnd),
    );
    if (back.length === 0) return { refunded: 0 };
    const after = { allowance: wallet.allowanceBalance, topup: wallet.topupBalance };
    const rows: LedgerRow[] = [];
    for (const group of back) {
      after[group.bucket] += group.outstanding;
      const change = {
        bucket: group.bucket,
        amount: group.outstanding,
        after: after[group.bucket],
        periodEnd: group.periodEnd,
      };
      rows.push(ledgerRow(wallet, change, { reason: options.reason ?? 'refund', reference: options.reference }));
    }
    await setWalletBalances(tx, { orgId: wallet.orgId, walletId: wallet.id }, after);
    await appendLedgerRows(tx, rows);
    return { refunded: back.reduce((sum, group) => sum + group.outstanding, 0) };
  });
}

function samePeriod(a: Date | null, b: Date | null): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

export type AllowanceReset = Owner & {
  amount: number;
  period: { start: Date; end: Date };
  /** The end of the period after this one: used instead of `period.end` when a rollover would leave under 15 days. */
  longerEnd: Date;
  now: Date;
};

const MIN_ROLLOVER_MS = 15 * 24 * 3600 * 1000;

/**
 * Starts a new allowance period for one wallet: what is left of the old allowance expires and the new amount is set.
 * A wallet whose period has not ended is left alone, so running it twice in a period changes nothing.
 */
export async function resetAllowance(db: Db, options: AllowanceReset): Promise<'created' | 'reset' | 'unchanged'> {
  return db.transaction(async (tx) => {
    const wallet = await lockOrCreateWallet(tx, options);
    const ends = wallet.allowancePeriodEnd;
    if (ends && ends > options.now) return 'unchanged';
    const shortRollover = ends !== null && options.period.end.getTime() - options.now.getTime() < MIN_ROLLOVER_MS;
    const period = shortRollover ? { ...options.period, end: options.longerEnd } : options.period;
    const rows: LedgerRow[] = [];
    if (wallet.allowanceBalance > 0) {
      const change = { bucket: 'allowance' as const, amount: -wallet.allowanceBalance, after: 0, periodEnd: ends };
      rows.push(ledgerRow(wallet, change, { reason: 'allowance_expiry' }));
    }
    if (options.amount > 0) {
      const change = {
        bucket: 'allowance' as const,
        amount: options.amount,
        after: options.amount,
        periodEnd: period.end,
      };
      rows.push(ledgerRow(wallet, change, { reason: 'allowance_reset' }));
    }
    await setWalletBalances(
      tx,
      { orgId: wallet.orgId, walletId: wallet.id },
      { allowance: options.amount, topup: wallet.topupBalance },
    );
    await setAllowancePeriod(tx, { orgId: wallet.orgId, walletId: wallet.id }, period);
    await appendLedgerRows(tx, rows);
    return ends ? 'reset' : 'created';
  });
}

/**
 * Closes a person's wallets when they leave: top-ups move to the organisation reserve (a ledger row on each side) and what is
 * left of the allowance ends. Runs inside the caller's transaction.
 */
export async function closeSeatWallets(tx: Tx, scope: { orgId: string; userId: string }): Promise<void> {
  const wallets = await listWalletsForOwner(tx, scope.orgId, scope.userId);
  for (const found of wallets) {
    const wallet = await lockWallet(tx, {
      orgId: scope.orgId,
      userId: scope.userId,
      type: found.creditType as CreditType,
    });
    if (!wallet) continue;
    const rows: LedgerRow[] = [];
    if (wallet.allowanceBalance > 0) {
      const change = {
        bucket: 'allowance' as const,
        amount: -wallet.allowanceBalance,
        after: 0,
        periodEnd: wallet.allowancePeriodEnd,
      };
      rows.push(ledgerRow(wallet, change, { reason: 'allowance_expiry' }));
    }
    if (wallet.topupBalance > 0) {
      const reserve = await lockOrCreateWallet(tx, {
        orgId: scope.orgId,
        userId: null,
        type: wallet.creditType as CreditType,
      });
      const after = reserve.topupBalance + wallet.topupBalance;
      rows.push(
        ledgerRow(
          wallet,
          { bucket: 'topup', amount: -wallet.topupBalance, after: 0 },
          { reason: 'seat_removed', reference: scope.userId },
        ),
      );
      rows.push(
        ledgerRow(
          reserve,
          { bucket: 'topup', amount: wallet.topupBalance, after },
          { reason: 'seat_removed', reference: scope.userId },
        ),
      );
      await setWalletBalances(
        tx,
        { orgId: reserve.orgId, walletId: reserve.id },
        { allowance: reserve.allowanceBalance, topup: after },
      );
    }
    await setWalletBalances(tx, { orgId: wallet.orgId, walletId: wallet.id }, { allowance: 0, topup: 0 });
    await setAllowancePeriod(tx, { orgId: wallet.orgId, walletId: wallet.id }, { start: null, end: null });
    await appendLedgerRows(tx, rows);
  }
}
