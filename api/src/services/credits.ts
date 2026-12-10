import type { Db } from '../db/index.js';
import { CREDIT_TYPES, type CreditBucket, type CreditReason, type CreditType } from '../lib/credit-types.js';
import { appendLedgerRows, outstandingSpend, type LedgerRow } from '../repositories/credit-ledger.js';
import {
  findWallet,
  listWalletsForOwner,
  lockOrCreateWallet,
  lockWallet,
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
  change: { bucket: CreditBucket; amount: number; after: number },
  why: {
    reason: CreditReason;
    reference?: string;
    actorUserId?: string;
  },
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
export async function grantCredits(db: Db, options: GrantOptions): Promise<number> {
  assertWholeAmount(options.amount);
  if (options.userId === null && options.bucket === 'allowance') {
    throw new Error('The organisation reserve holds top-up credits only');
  }
  return db.transaction(async (tx) => {
    const wallet = await lockOrCreateWallet(tx, options);
    const balances = { allowance: wallet.allowanceBalance, topup: wallet.topupBalance };
    balances[options.bucket] += options.amount;
    await setWalletBalances(tx, wallet.id, balances);
    await appendLedgerRows(tx, [
      ledgerRow(wallet, { bucket: options.bucket, amount: options.amount, after: balances[options.bucket] }, options),
    ]);
    return balances[options.bucket];
  });
}

export type SpendOptions = Owner & { amount: number; reference: string };

/** Spends from the monthly allowance first, then top-ups. Nothing changes when the wallet cannot cover the amount. */
export async function spendCredits(db: Db, options: SpendOptions): Promise<SpendResult> {
  assertWholeAmount(options.amount);
  return db.transaction(async (tx) => {
    const wallet = await lockWallet(tx, options);
    const balance = wallet ? wallet.allowanceBalance + wallet.topupBalance : 0;
    if (!wallet || balance < options.amount) {
      return { ok: false, shortBy: options.amount - balance, balance };
    }
    const fromAllowance = Math.min(wallet.allowanceBalance, options.amount);
    const fromTopup = options.amount - fromAllowance;
    const after = { allowance: wallet.allowanceBalance - fromAllowance, topup: wallet.topupBalance - fromTopup };
    await setWalletBalances(tx, wallet.id, after);
    await appendLedgerRows(tx, spendRows(wallet, { fromAllowance, fromTopup, after }, options.reference));
    return { ok: true };
  });
}

function spendRows(
  wallet: CreditWallet,
  spent: { fromAllowance: number; fromTopup: number; after: { allowance: number; topup: number } },
  reference: string,
): LedgerRow[] {
  const why = { reason: 'spend' as const, reference };
  const rows: LedgerRow[] = [];
  if (spent.fromAllowance > 0) {
    rows.push(
      ledgerRow(wallet, { bucket: 'allowance', amount: -spent.fromAllowance, after: spent.after.allowance }, why),
    );
  }
  if (spent.fromTopup > 0) {
    rows.push(ledgerRow(wallet, { bucket: 'topup', amount: -spent.fromTopup, after: spent.after.topup }, why));
  }
  return rows;
}

export type RefundOptions = Owner & { reference: string };

/** Returns what a reference spent, to the buckets it came from. A second refund for the same reference returns nothing. */
export async function refundCredits(db: Db, options: RefundOptions): Promise<{ refunded: number }> {
  return db.transaction(async (tx) => {
    const wallet = await lockWallet(tx, options);
    if (!wallet) return { refunded: 0 };
    const back = await outstandingSpend(tx, {
      orgId: options.orgId,
      walletId: wallet.id,
      reference: options.reference,
    });
    const after = { allowance: wallet.allowanceBalance + back.allowance, topup: wallet.topupBalance + back.topup };
    const rows = refundRows(wallet, back, after, options.reference);
    if (rows.length === 0) return { refunded: 0 };
    await setWalletBalances(tx, wallet.id, after);
    await appendLedgerRows(tx, rows);
    return { refunded: back.allowance + back.topup };
  });
}

function refundRows(
  wallet: CreditWallet,
  back: { allowance: number; topup: number },
  after: { allowance: number; topup: number },
  reference: string,
): LedgerRow[] {
  const why = { reason: 'refund' as const, reference };
  const rows: LedgerRow[] = [];
  if (back.allowance > 0)
    rows.push(ledgerRow(wallet, { bucket: 'allowance', amount: back.allowance, after: after.allowance }, why));
  if (back.topup > 0) rows.push(ledgerRow(wallet, { bucket: 'topup', amount: back.topup, after: after.topup }, why));
  return rows;
}

export type { Tx };
