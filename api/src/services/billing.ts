import { randomUUID } from 'node:crypto';
import { BillingError } from './billing-error.js';
import type { Db } from '../db/index.js';
import {
  expireStaleOpenInvoices,
  findBillingCustomer,
  findPendingInvoice,
  findSubscription,
  insertInvoice,
  lockSubscription,
  markInvoiceFailed,
  markInvoicePaid,
  markOrgPaid,
  saveMethodUpdate,
  updateSubscription,
  upsertSubscription,
  type Invoice,
  type NewInvoice,
  type Subscription,
} from '../repositories/billing-records.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { ACTIVE_PROVIDER_KEY, isProviderEnabled } from './payment-providers.js';
import { getPricing, periodPriceCents } from './pricing.js';

export { periodPriceCents };
import { getProvider } from './payments/registry.js';
import { grantPackCredits } from './credit-pack-grant.js';
import { countSeats } from './seats.js';
import type { Interval } from './pricing.js';

export type { Interval };

/** The end of the period that starts at `from`. `anchorDay` keeps the billing day, so a short month does not move it for good. */
export function addInterval(from: Date, interval: Interval, anchorDay = from.getUTCDate()): Date {
  const next = new Date(from);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + (interval === 'month' ? 1 : 12));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(anchorDay, lastDay));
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

type Provider = ReturnType<typeof getProvider>;

async function activeProvider(db: Db) {
  const name = (await readSettingValues(db, [ACTIVE_PROVIDER_KEY]))[ACTIVE_PROVIDER_KEY] ?? '';
  if (!name) throw new BillingError('No payment provider is set up yet. Ask ChannelOps support.');
  if (!(await isProviderEnabled(db, name))) {
    throw new BillingError('The payment provider is switched off. Ask ChannelOps support.');
  }
  return getProvider(name);
}

type PendingInvoice = { provider: Provider; values: NewInvoice };

/** What the first invoice would be, worked out without writing anything. */
export async function planSignupInvoice(db: Db, input: { orgId: string; interval: Interval }): Promise<PendingInvoice> {
  const provider = await activeProvider(db);
  const pricing = await getPricing(db);
  const unitPriceCents = periodPriceCents(pricing, input.interval);
  if (pricing.seatPriceCents <= 0 || unitPriceCents <= 0) {
    throw new BillingError('The price per seat has not been set yet. Ask ChannelOps support.');
  }
  const seats = Math.max(1, await countSeats(db, input.orgId));
  const now = new Date();
  return {
    provider,
    values: {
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
    },
  };
}

/** Sends the customer to the provider's page for an invoice that is saved; an invoice whose page cannot be opened is marked failed. */
export async function openInvoicePage(
  db: Db,
  input: { provider: Provider; invoice: Invoice; email: string; returnUrl: string },
): Promise<{ url: string; invoiceId: string }> {
  try {
    const { url } = await input.provider.startCheckout({
      reference: input.invoice.reference,
      amountCents: input.invoice.amountCents,
      customerEmail: input.email,
      returnUrl: input.returnUrl,
    });
    return { url, invoiceId: input.invoice.id };
  } catch (err) {
    await markInvoiceFailed(db, input.invoice.id, 'The payment page could not be opened');
    throw err;
  }
}

/** Opens an invoice for the first period and returns the provider's page where the customer pays and saves a payment method. */
export async function startSubscriptionCheckout(
  db: Db,
  input: { orgId: string; interval: Interval; email: string; returnUrl: string },
): Promise<{ url: string; invoiceId: string }> {
  const { provider, values } = await planSignupInvoice(db, input);
  const invoice = await insertInvoice(db, values);
  return openInvoicePage(db, { provider, invoice, email: input.email, returnUrl: input.returnUrl });
}

/** Opens the provider's page where the customer saves a new payment method. The webhook that follows is matched by the reference. */
export async function startPaymentMethodUpdate(
  db: Db,
  input: { orgId: string; returnUrl: string },
): Promise<{ url: string }> {
  const sub = await findSubscription(db, input.orgId);
  const customer = sub && (await findBillingCustomer(db, { orgId: input.orgId, provider: sub.provider }));
  if (!sub || !customer) throw new BillingError('There is no payment method on file to update');
  if (!(await isProviderEnabled(db, sub.provider))) {
    throw new BillingError('This payment provider is no longer used. Start a new payment to keep your plan.');
  }
  const reference = `upd_${randomUUID()}`;
  const page = await getProvider(sub.provider).startMethodUpdate({
    reference,
    customerRef: customer.customerRef,
    returnUrl: input.returnUrl,
  });
  await saveMethodUpdate(db, { reference, orgId: input.orgId, provider: sub.provider });
  return page;
}

/**
 * Records a paid invoice: the first payment creates the subscription, a renewal moves the period on, a seat adds seats.
 * An invoice that is already paid is left alone, so the charge call and the webhook cannot both count the same payment.
 */
export async function settlePaidInvoice(tx: Tx, invoice: Invoice, providerPaymentId: string | null): Promise<void> {
  if (!(await markInvoicePaid(tx, invoice.id, providerPaymentId))) return;
  if (invoice.kind === 'signup') {
    const now = new Date();
    const sub = await upsertSubscription(tx, {
      orgId: invoice.orgId,
      provider: invoice.provider,
      interval: invoice.interval,
      seats: invoice.seats,
      unitPriceCents: invoice.unitPriceCents,
      anchorDay: now.getUTCDate(),
      periodStart: now,
      periodEnd: addInterval(now, invoice.interval as Interval),
    });
    await markOrgPaid(tx, invoice.orgId, sub.periodEnd);
  } else if (invoice.kind === 'pack') {
    await grantPackCredits(tx, invoice, providerPaymentId);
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
    else console.error(`[billing] seat invoice ${invoice.reference} was paid but the organisation has no subscription`);
  }
}

/** `declined` is set when the customer's payment failed, not when a charge was skipped or is still being processed. */
export type ChargeOutcome = { ok: true; chargedCents: number } | { ok: false; reason: string; declined?: true };

function providerOrNull(name: string) {
  try {
    return getProvider(name);
  } catch {
    return null;
  }
}

/** Charges the saved method for an invoice. A failed charge is recorded; a pending one is left for the webhook. */
async function chargeInvoice(db: Db, sub: Subscription, invoice: Invoice): Promise<ChargeOutcome> {
  const customer = await findBillingCustomer(db, { orgId: sub.orgId, provider: sub.provider });
  if (!customer?.methodRef) {
    await markInvoiceFailed(db, invoice.id, 'No saved payment method');
    return { ok: false, reason: 'No saved payment method', declined: true };
  }
  const provider = (await isProviderEnabled(db, sub.provider)) ? providerOrNull(sub.provider) : null;
  if (!provider) {
    const reason = 'The payment provider is not available';
    await markInvoiceFailed(db, invoice.id, reason);
    return { ok: false, reason };
  }
  const result = await provider.chargeSavedMethod({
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
  return { ok: false, reason, declined: true };
}

type Planned = { sub: Subscription; invoice: Invoice } | { skip: ChargeOutcome };

/**
 * Works out and records an invoice while holding the subscription row, and refuses when one of that kind is already
 * waiting for its payment, so a second call or a re-run cannot ask the provider for the same money twice.
 */
async function planInvoice(
  db: Db,
  orgId: string,
  plan: (sub: Subscription, tx: Tx) => Promise<NewInvoice | ChargeOutcome>,
  kind: 'seat_added' | 'renewal',
): Promise<Planned> {
  return db.transaction(async (tx) => {
    const sub = await lockSubscription(tx, orgId);
    await expireStaleOpenInvoices(tx, orgId, new Date());
    if (!sub || sub.status !== 'active') return { skip: { ok: false, reason: 'There is no active subscription' } };
    if (await findPendingInvoice(tx, { orgId, kind })) {
      return { skip: { ok: false, reason: 'A charge for this is already waiting for its payment' } };
    }
    const planned = await plan(sub, tx);
    if ('ok' in planned) return { skip: planned };
    return { sub, invoice: await insertInvoice(tx, planned) };
  });
}

/** Seats added since the last charge are paid for the rest of the period. Seats removed change nothing until the renewal. */
export async function chargeForAddedSeats(db: Db, orgId: string, now: Date): Promise<ChargeOutcome> {
  const planned = await planInvoice(
    db,
    orgId,
    async (sub, tx) => {
      const added = (await countSeats(tx, orgId)) - sub.seats;
      if (added <= 0) return { ok: true, chargedCents: 0 };
      const amountCents = proratedChargeCents({ ...sub, now, seats: added });
      if (amountCents === 0) {
        await updateSubscription(tx, orgId, { seats: sub.seats + added });
        return { ok: true, chargedCents: 0 };
      }
      return {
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
      };
    },
    'seat_added',
  );
  if ('skip' in planned) return planned.skip;
  return chargeInvoice(db, planned.sub, planned.invoice);
}

/** Charges the next period for the seats there are now, at the price the subscription was created with. Not before the period ends. */
export async function renewSubscription(db: Db, orgId: string, now: Date): Promise<ChargeOutcome> {
  const planned = await planInvoice(
    db,
    orgId,
    async (sub, tx) => {
      if (now.getTime() < sub.periodEnd.getTime()) return { ok: false, reason: 'The subscription is not due yet' };
      const seats = Math.max(1, await countSeats(tx, orgId));
      return {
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
        periodEnd: addInterval(sub.periodEnd, sub.interval as Interval, sub.anchorDay),
      };
    },
    'renewal',
  );
  if ('skip' in planned) return planned.skip;
  return chargeInvoice(db, planned.sub, planned.invoice);
}
