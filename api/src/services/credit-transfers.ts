import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.js';
import type { CreditType } from '../lib/credit-types.js';
import { appendLedgerRows, type LedgerRow } from '../repositories/credit-ledger.js';
import {
  lockOrCreateWallet,
  lockWallet,
  setAllowancePeriod,
  setWalletBalances,
  type CreditWallet,
  type Tx,
} from '../repositories/credit-wallets.js';
import { isActiveMember } from '../repositories/seats.js';

export type TransferResult = { ok: true } | { ok: false; status: 404 | 409; error: string };

const refuse = (status: 404 | 409, error: string): TransferResult => ({ ok: false, status, error });

type Move = { orgId: string; type: CreditType; amount: number; actorUserId: string; reference?: string };

function row(
  wallet: CreditWallet,
  change: { reason: 'transfer_in' | 'transfer_out'; bucket: 'allowance' | 'topup'; amount: number; after: number },
  move: Move & { reference: string },
  periodEnd: Date | null = null,
): LedgerRow {
  return {
    orgId: wallet.orgId,
    walletId: wallet.id,
    creditType: wallet.creditType,
    bucket: change.bucket,
    amount: change.amount,
    balanceAfter: change.after,
    reason: change.reason,
    reference: move.reference,
    actorUserId: move.actorUserId,
    allowancePeriodEnd: periodEnd,
  };
}

/**
 * Moves top-up credits from the organisation reserve to a person. Credits already given to a person cannot be moved back:
 * only unspent allowance moves between people (moveAllowance).
 */
export async function moveFromReserve(db: Db | Tx, move: Move & { toUserId: string }): Promise<TransferResult> {
  if (!(await isActiveMember(db, move.orgId, move.toUserId))) return refuse(404, 'That person is not on this team');
  const reference = move.reference ?? `transfer:${randomUUID()}`;
  return db.transaction(async (tx) => {
    const reserve = await lockOrCreateWallet(tx, { orgId: move.orgId, userId: null, type: move.type });
    if (reserve.topupBalance < move.amount) {
      return refuse(
        409,
        `The team's shared credits hold ${reserve.topupBalance} ${move.type} credits, short by ${move.amount - reserve.topupBalance}.`,
      );
    }
    const person = await lockOrCreateWallet(tx, { orgId: move.orgId, userId: move.toUserId, type: move.type });
    const reserveAfter = reserve.topupBalance - move.amount;
    const personAfter = person.topupBalance + move.amount;
    await setWalletBalances(tx, { orgId: move.orgId, walletId: reserve.id }, { allowance: 0, topup: reserveAfter });
    await setWalletBalances(
      tx,
      { orgId: move.orgId, walletId: person.id },
      { allowance: person.allowanceBalance, topup: personAfter },
    );
    const full = { ...move, reference };
    await appendLedgerRows(tx, [
      row(reserve, { reason: 'transfer_out', bucket: 'topup', amount: -move.amount, after: reserveAfter }, full),
      row(person, { reason: 'transfer_in', bucket: 'topup', amount: move.amount, after: personAfter }, full),
    ]);
    return { ok: true };
  });
}

/** Moves unspent allowance from one person to another. The credits keep the period end they had, so they still expire on the same day. */
export async function moveAllowance(
  db: Db,
  move: Move & { fromUserId: string; toUserId: string },
): Promise<TransferResult> {
  if (move.fromUserId === move.toUserId) return refuse(409, 'Choose two different people');
  for (const userId of [move.fromUserId, move.toUserId]) {
    if (!(await isActiveMember(db, move.orgId, userId))) return refuse(404, 'That person is not on this team');
  }
  const reference = move.reference ?? `transfer:${randomUUID()}`;
  return db.transaction(async (tx) => {
    const [first, second] = [move.fromUserId, move.toUserId].sort();
    await lockOrCreateWallet(tx, { orgId: move.orgId, userId: first ?? '', type: move.type });
    await lockOrCreateWallet(tx, { orgId: move.orgId, userId: second ?? '', type: move.type });
    const from = await lockWallet(tx, { orgId: move.orgId, userId: move.fromUserId, type: move.type });
    const to = await lockWallet(tx, { orgId: move.orgId, userId: move.toUserId, type: move.type });
    if (!from || !to) return refuse(409, 'Those wallets could not be found');
    const blocked = allowanceBlock(from, to, move.amount);
    if (blocked) return refuse(409, blocked);
    return applyAllowanceMove(tx, { from, to }, { ...move, reference });
  });
}

function allowanceBlock(from: CreditWallet, to: CreditWallet, amount: number): string | null {
  const end = from.allowancePeriodEnd;
  if (end && end.getTime() <= Date.now()) return 'That allowance has expired, so it cannot be moved';
  if (from.allowanceBalance < amount) {
    return `That person has ${from.allowanceBalance} unspent allowance credits. Only allowance can be moved, not credits that were bought.`;
  }
  const receiverEnd = to.allowancePeriodEnd;
  const receiverLive = receiverEnd !== null && receiverEnd.getTime() > Date.now();
  if (receiverLive && receiverEnd.getTime() !== end?.getTime()) {
    return 'The other person has allowance that ends on a different day, so the two cannot be mixed';
  }
  return null;
}

async function applyAllowanceMove(
  tx: Tx,
  wallets: { from: CreditWallet; to: CreditWallet },
  move: Move & { reference: string },
): Promise<TransferResult> {
  const { from, to } = wallets;
  const fromAfter = from.allowanceBalance - move.amount;
  const toAfter = to.allowanceBalance + move.amount;
  await setWalletBalances(
    tx,
    { orgId: move.orgId, walletId: from.id },
    { allowance: fromAfter, topup: from.topupBalance },
  );
  await setWalletBalances(tx, { orgId: move.orgId, walletId: to.id }, { allowance: toAfter, topup: to.topupBalance });
  await setAllowancePeriod(
    tx,
    { orgId: move.orgId, walletId: to.id },
    { start: from.allowancePeriodStart, end: from.allowancePeriodEnd },
  );
  const end = from.allowancePeriodEnd;
  await appendLedgerRows(tx, [
    row(from, { reason: 'transfer_out', bucket: 'allowance', amount: -move.amount, after: fromAfter }, move, end),
    row(to, { reason: 'transfer_in', bucket: 'allowance', amount: move.amount, after: toAfter }, move, end),
  ]);
  return { ok: true };
}
