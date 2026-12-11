import type { Db } from '../db/index.js';
import { CREDIT_TYPES, type CreditType } from '../lib/credit-types.js';
import {
  findCreditOverride,
  findCreditRate,
  listCreditPacks,
  listCreditRates,
  listCreditTypes,
  readSettingValues,
} from '../repositories/credit-settings.js';

export const FALLBACK_COUNTRY = 'XX';
export const FALLBACK_CATEGORY = 'default';

export const BILLING_SETTING_KEYS = {
  seatPriceCents: 'seat_price_cents',
  annualDiscountMonths: 'annual_discount_months',
  paymentGraceDays: 'payment_grace_days',
  paymentRetryDays: 'payment_retry_days',
  alertLevels: 'credit_alert_levels',
  creditsEnforced: 'credits_enforced',
} as const;

export type Interval = 'month' | 'year';

/** What one seat costs for one interval. A year is twelve months minus the discount months. */
export function periodPriceCents(
  pricing: { seatPriceCents: number; annualDiscountMonths: number },
  interval: Interval,
): number {
  return interval === 'month' ? pricing.seatPriceCents : pricing.seatPriceCents * (12 - pricing.annualDiscountMonths);
}

export type Pack = { id: string; creditType: string; name: string; credits: number; priceCents: number };

export type Pricing = {
  seatPriceCents: number;
  annualDiscountMonths: number;
  paymentGraceDays: number;
  paymentRetryDays: number[];
  alertLevels: number[];
  creditsEnforced: boolean;
  allowances: Record<string, number>;
  packs: Pack[];
};

export function parseAlertLevels(value: string): number[] {
  return value
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** Everything staff set, read at the time it is used. A price of 0 means staff have not set one yet. */
export async function getPricing(db: Db): Promise<Pricing> {
  const keys = Object.values(BILLING_SETTING_KEYS);
  const [settings, types, packs] = await Promise.all([
    readSettingValues(db, keys),
    listCreditTypes(db),
    listCreditPacks(db, { activeOnly: true }),
  ]);
  const number = (key: string) => Number(settings[key] ?? 0);
  return {
    seatPriceCents: number(BILLING_SETTING_KEYS.seatPriceCents),
    annualDiscountMonths: number(BILLING_SETTING_KEYS.annualDiscountMonths),
    paymentGraceDays: number(BILLING_SETTING_KEYS.paymentGraceDays),
    paymentRetryDays: parseAlertLevels(settings[BILLING_SETTING_KEYS.paymentRetryDays] ?? ''),
    alertLevels: parseAlertLevels(settings[BILLING_SETTING_KEYS.alertLevels] ?? ''),
    creditsEnforced: settings[BILLING_SETTING_KEYS.creditsEnforced] === 'true',
    allowances: Object.fromEntries(types.map((t) => [t.creditType, t.allowancePerSeatMonthly])),
    packs: packs.map(({ id, creditType, name, credits, priceCents }) => ({
      id,
      creditType,
      name,
      credits,
      priceCents,
    })),
  };
}

/** The most specific rate wins: country and category, then any country with the category, then the country's default category, then the all-default row. */
export async function getRate(
  db: Db,
  options: { creditType: CreditType; country: string; category: string },
): Promise<number | null> {
  const { creditType, country, category } = options;
  const candidates = [
    { country, category },
    { country: FALLBACK_COUNTRY, category },
    { country, category: FALLBACK_CATEGORY },
    { country: FALLBACK_COUNTRY, category: FALLBACK_CATEGORY },
  ];
  for (const candidate of candidates) {
    const row = await findCreditRate(db, { creditType, ...candidate });
    if (row) return row.creditsPerSend;
  }
  return null;
}

/** The allowance one seat gets for a credit type: the org's override until it ends, otherwise the global value. */
export async function allowanceForOrg(
  db: Db,
  options: { orgId: string; creditType: CreditType; now: Date },
): Promise<number> {
  const override = await findCreditOverride(db, options);
  if (override && override.expiresAt > options.now) return override.allowancePerSeat;
  const types = await listCreditTypes(db);
  return types.find((t) => t.creditType === options.creditType)?.allowancePerSeatMonthly ?? 0;
}

export function isCreditType(value: string): value is CreditType {
  return (CREDIT_TYPES as readonly string[]).includes(value);
}

/** Everything the staff page shows: the billing values, every credit type, every rate and every pack, hidden ones included. */
export async function getCreditSettings(db: Db) {
  const [pricing, creditTypes, rates, packs] = await Promise.all([
    getPricing(db),
    listCreditTypes(db),
    listCreditRates(db),
    listCreditPacks(db, { activeOnly: false }),
  ]);
  const { seatPriceCents, annualDiscountMonths, paymentGraceDays, paymentRetryDays, alertLevels, creditsEnforced } =
    pricing;
  return {
    billing: {
      seatPriceCents,
      annualDiscountMonths,
      paymentGraceDays,
      paymentRetryDays,
      alertLevels,
      creditsEnforced,
    },
    creditTypes,
    rates,
    packs,
  };
}

/** What the public price list shows: nothing about retries, grace periods or the credits switch. */
export async function getPublicPricing(db: Db) {
  const p = await getPricing(db);
  return {
    seatPriceCents: p.seatPriceCents,
    monthlyCents: periodPriceCents(p, 'month'),
    annualCents: periodPriceCents(p, 'year'),
    annualDiscountMonths: p.annualDiscountMonths,
    allowances: p.allowances,
    packs: p.packs,
  };
}
