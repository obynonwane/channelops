import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.js';
import { findCreditRate } from '../repositories/credit-settings.js';
import { refundCredits, spendCredits } from './credits.js';
import { FALLBACK_COUNTRY } from './pricing.js';

export type RentalMonths = 3 | 6 | 12;
export const RENTAL_MONTHS: RentalMonths[] = [3, 6, 12];

/** Raised for a rental that cannot go ahead for credits; the message is plain text for the person. */
export class RentalError extends Error {
  constructor(
    message: string,
    readonly status: 402 | 409,
  ) {
    super(message);
  }
}

/** The staff-set price in credits of one rental length, or null when none is set. */
export async function rentalPrice(db: Db, months: RentalMonths): Promise<number | null> {
  const row = await findCreditRate(db, {
    creditType: 'sms',
    country: FALLBACK_COUNTRY,
    category: `number_${months}mo`,
  });
  return row?.creditsPerSend ?? null;
}

/**
 * Takes the price of a rental from the team's shared SMS credits and runs the step that rents it. The credits go back
 * when that step fails.
 */
export async function payForRental<T>(db: Db, orgId: string, months: RentalMonths, run: () => Promise<T>): Promise<T> {
  const price = await rentalPrice(db, months);
  if (price === null) throw new RentalError('No credit price is set for SMS numbers. Ask ChannelOps support.', 409);
  const charge = { orgId, userId: null, type: 'sms' as const, reference: `sms-number:${randomUUID()}` };
  const result = await spendCredits(db, { ...charge, amount: price });
  if (!result.ok) {
    throw new RentalError(
      `Not enough SMS credits: renting a number for ${months} months needs ${price} and your team's shared credits have ${result.balance} (short by ${price - result.balance}). Ask an Org Owner or Org Admin to add credits.`,
      402,
    );
  }
  try {
    return await run();
  } catch (err) {
    await refundCredits(db, charge).catch((e: unknown) =>
      console.error('[sms-number] could not give credits back:', e instanceof Error ? e.message : e),
    );
    throw err;
  }
}
