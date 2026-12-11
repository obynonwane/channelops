import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.js';
import {
  findBillingCustomer,
  findSubscription,
  insertInvoice,
  markInvoiceFailed,
  markInvoicePaid,
  markOrgPaid,
  updateSubscription,
  upsertSubscription,
  type Invoice,
  type Subscription,
} from '../repositories/billing-records.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { getPricing } from './pricing.js';
import { getProvider } from './payments/registry.js';
import { countSeats } from './seats.js';

export type Interval = 'month' | 'year';

export const ACTIVE_PROVIDER_KEY = 'active_payment_provider';

/** What one seat costs for one interval. A year is twelve months minus the discount months. */
export function periodPriceCents(
  pricing: { seatPriceCents: number; annualDiscountMonths: number },
  interval: Interval,
): number {
  return interval === 'month' ? pricing.seatPriceCents : pricing.seatPriceCents * (12 - pricing.annualDiscountMonths);
}

export function addInterval(from: Date, interval: Interval): Date {
  const next = new Date(from);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + (interval === 'month' ? 1 : 12));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next;
}

/** The share of the period that is left, rounded to the cent. Nothing is charged once the period is over. */
export function proratedChargeCents(input: {
  unitPriceCents: number;
  periodStart: Date;
  periodEnd: Date;
  now: Date;
  seats: number;
}): number {
  const total = input.periodEnd.getTime() - input.periodStart.getTime();
  const left = Math.max(0, Math.min(total, input.periodEnd.getTime() - input.now.getTime()));
  return total <= 0 ? 0 : Math.round((input.unitPriceCents * input.seats * left) / total);
}

const newReference = () => `inv_${randomUUID()}`;

async function activeProvider(db: Db) {
  const name = (await readSettingValues(db, [ACTIVE_PROVIDER_KEY]))[ACTIVE_PROVIDER_KEY] ?? '';
  if (!name) throw new Error('No payment provider is set up yet. Ask ChannelOps support.');
  return getProvider(name);
}

/** Opens an invoice for the first period and returns the provider's page where the customer pays and saves a payment method. */
export async function startSubscriptionCheckout(
  db: Db,
  input: { orgId: string; interval: Interval; email: string; returnUrl: string },
): Promise<{ url: string; invoiceId: string }> {
  const provider = await activeProvider(db);
  const pricing = await getPricing(db);
  if (pricing.seatPriceCents <= 0) throw new Error('The price per seat has not been set yet. Ask ChannelOps support.');
  const seats = Math.max(1, await countSeats(db, input.orgId));
  const unitPriceCents = periodPriceCents(pricing, input.interval);
  const now = new Date();
  const invoice = await insertInvoice(db, {
    orgId: input.orgId,
    provider: provider.name,
    reference: newReference(),
    kind: 'signup',
    interval: input.interval,
    seats,
    unitPriceCents,
    amountCents: unitPriceCents * seats,
    periodStart: now,
    periodEnd: addInterval(now, input.interval),
  });
  const { url } = await provider.startCheckout({
    reference: invoice.reference,
    amountCents: invoice.amountCents,
    customerEmail: input.email,
    returnUrl: input.returnUrl,
  });
  return { url, invoiceId: invoice.id };
}

/** Records a paid invoice: the first payment creates the subscription, a renewal moves the period on, a seat adds seats. */
export async function settlePaidInvoice(tx: Tx, invoice: Invoice, providerPaymentId: string | null): Promise<void> {
  await markInvoicePaid(tx, invoice.id, providerPaymentId);
  if (invoice.kind === 'signup') {
    const sub = await upsertSubscription(tx, {
      orgId: invoice.orgId,
      provider: invoice.provider,
      interval: invoice.interval,
      seats: invoice.seats,
      unitPriceCents: invoice.unitPriceCents,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
    });
    await markOrgPaid(tx, invoice.orgId, sub.periodEnd);
  } else if (invoice.kind === 'renewal') {
    await updateSubscription(tx, invoice.orgId, {
      seats: invoice.seats,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
    });
    await markOrgPaid(tx, invoice.orgId, invoice.periodEnd);
  } else {
    const sub = await findSubscription(tx, invoice.orgId);
    if (sub) await updateSubscription(tx, invoice.orgId, { seats: sub.seats + invoice.seats });
  }
}

export type ChargeOutcome = { ok: true; chargedCents: number } | { ok: false; reason: string };

type Charged = { sub: Subscription; invoice: Invoice };

/** Charges the saved method for an invoice. A failed or pending charge leaves the invoice for the webhook or the retry. */
async function chargeInvoice(db: Db, { sub, invoice }: Charged): Promise<ChargeOutcome> {
  const customer = await findBillingCustomer(db, { orgId: sub.orgId, provider: sub.provider });
  if (!customer?.methodRef) {
    await markInvoiceFailed(db, invoice.id, 'No saved payment method');
    return { ok: false, reason: 'No saved payment method' };
  }
  const result = await getProvider(sub.provider).chargeSavedMethod({
    reference: invoice.reference,
    amountCents: invoice.amountCents,
    customerRef: customer.customerRef,
    methodRef: customer.methodRef,
  });
  if (result.status === 'succeeded') {
    await db.transaction((tx) => settlePaidInvoice(tx, invoice, result.providerPaymentId));
    return { ok: true, chargedCents: invoice.amountCents };
  }
  if (result.status === 'pending') return { ok: false, reason: 'The payment is still being processed' };
  const reason = result.reason ?? 'The payment was declined';
  await markInvoiceFailed(db, invoice.id, reason);
  return { ok: false, reason };
}

/** Seats added since the last charge are paid for the rest of the period. Seats removed change nothing until the renewal. */
export async function chargeForAddedSeats(db: Db, orgId: string, now: Date): Promise<ChargeOutcome> {
  const sub = await findSubscription(db, orgId);
  if (!sub || sub.status !== 'active') return { ok: true, chargedCents: 0 };
  const added = (await countSeats(db, orgId)) - sub.seats;
  if (added <= 0) return { ok: true, chargedCents: 0 };
  const amountCents = proratedChargeCents({ ...sub, now, seats: added });
  if (amountCents === 0) {
    await db.transaction((tx) => updateSubscription(tx, orgId, { seats: sub.seats + added }));
    return { ok: true, chargedCents: 0 };
  }
  const invoice = await insertInvoice(db, {
    orgId,
    subscriptionId: sub.id,
    provider: sub.provider,
    reference: newReference(),
    kind: 'seat_added',
    interval: sub.interval,
    seats: added,
    unitPriceCents: sub.unitPriceCents,
    amountCents,
    periodStart: sub.periodStart,
    periodEnd: sub.periodEnd,
  });
  return chargeInvoice(db, { sub, invoice });
}

/** Charges the next period for the seats there are now, at the price the subscription was created with. */
export async function renewSubscription(db: Db, orgId: string, _now: Date): Promise<ChargeOutcome> {
  const sub = await findSubscription(db, orgId);
  if (!sub || sub.status !== 'active') return { ok: false, reason: 'There is no active subscription' };
  const seats = Math.max(1, await countSeats(db, orgId));
  const invoice = await insertInvoice(db, {
    orgId,
    subscriptionId: sub.id,
    provider: sub.provider,
    reference: newReference(),
    kind: 'renewal',
    interval: sub.interval,
    seats,
    unitPriceCents: sub.unitPriceCents,
    amountCents: sub.unitPriceCents * seats,
    periodStart: sub.periodEnd,
    periodEnd: addInterval(sub.periodEnd, sub.interval as Interval),
  });
  return chargeInvoice(db, { sub, invoice });
}
