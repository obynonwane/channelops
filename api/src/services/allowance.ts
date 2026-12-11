import type { Db } from '../db/index.js';
import { CREDIT_TYPES, type CreditType } from '../lib/credit-types.js';
import {
  findAnchorDay,
  listSeatsMissingWallets,
  listSeatsWithEndedPeriod,
  type SeatRef,
} from '../repositories/allowance.js';
import { isActiveMember } from '../repositories/seats.js';
import { resetAllowance } from './credits.js';
import { allowanceForOrg } from './pricing.js';

const atDay = (year: number, month: number, day: number): Date => {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last)));
};

/** The month that contains `now`, from one billing day to the next, in UTC. A billing day that a short month lacks becomes its last day. */
export function allowancePeriod(anchorDay: number, now: Date): { start: Date; end: Date } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const thisMonth = atDay(year, month, anchorDay);
  if (thisMonth <= now) return { start: thisMonth, end: atDay(year, month + 1, anchorDay) };
  return { start: atDay(year, month - 1, anchorDay), end: thisMonth };
}

/** One lookup per organisation and credit type in a run, not one per seat. */
async function amountFor(
  db: Db,
  seat: { orgId: string; now: Date; amounts?: Map<string, number> },
  type: CreditType,
): Promise<number> {
  const key = `${seat.orgId}:${type}`;
  const known = seat.amounts?.get(key);
  if (known !== undefined) return known;
  const amount = await allowanceForOrg(db, { orgId: seat.orgId, creditType: type, now: seat.now });
  seat.amounts?.set(key, amount);
  return amount;
}

export type SeatWalletResult = { created: number; reset: number };

/**
 * Makes sure a seat has a wallet for every credit type holding the full allowance for the current period. Safe to repeat:
 * a wallet whose period has not ended is left alone. A person who is not a seat gets nothing.
 */
export async function ensureSeatWallets(
  db: Db,
  seat: { orgId: string; userId: string; now: Date; amounts?: Map<string, number> },
): Promise<SeatWalletResult> {
  const result: SeatWalletResult = { created: 0, reset: 0 };
  if (!(await isActiveMember(db, seat.orgId, seat.userId))) return result;
  const anchorDay = await findAnchorDay(db, seat.orgId);
  if (anchorDay === undefined) return result;
  const period = allowancePeriod(anchorDay, seat.now);
  const longerEnd = allowancePeriod(anchorDay, period.end).end;
  for (const type of CREDIT_TYPES) {
    const amount = await amountFor(db, seat, type);
    const outcome = await resetAllowance(db, {
      orgId: seat.orgId,
      userId: seat.userId,
      type,
      amount,
      period,
      longerEnd,
      now: seat.now,
    });
    if (outcome !== 'unchanged') result[outcome] += 1;
  }
  return result;
}

/** Gives a new or returning seat its wallets right away. A failure is logged, not thrown: the scheduled reset gives the seat its wallets later. */
export async function startSeatAllowance(db: Db, orgId: string, userId: string): Promise<void> {
  try {
    await ensureSeatWallets(db, { orgId, userId, now: new Date() });
  } catch (err) {
    console.error('[allowance] could not create wallets for a new seat:', err instanceof Error ? err.message : err);
  }
}

export type AllowanceRunResult = { reset: number; created: number; errors: number };

/** The scheduled job: starts the new period for every wallet whose period ended, and gives a seat that has no wallets its wallets. */
export async function resetDueAllowances(db: Db, now: Date): Promise<AllowanceRunResult> {
  const summary: AllowanceRunResult = { reset: 0, created: 0, errors: 0 };
  const seats = new Map<string, SeatRef>();
  const amounts = new Map<string, number>();
  const ended = await listSeatsWithEndedPeriod(db, now);
  const missing = await listSeatsMissingWallets(db, CREDIT_TYPES.length);
  for (const seat of [...ended, ...missing]) seats.set(seat.userId, seat);
  for (const seat of seats.values()) {
    try {
      const result = await ensureSeatWallets(db, { ...seat, now, amounts });
      summary.reset += result.reset;
      summary.created += result.created;
    } catch (err) {
      summary.errors += 1;
      console.error('[allowance] could not reset a seat:', err instanceof Error ? err.message : err);
    }
  }
  return summary;
}
