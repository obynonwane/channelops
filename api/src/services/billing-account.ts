import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.js';
import {
  findBillingCustomer,
  findOrgPaymentState,
  findOwedInvoice,
  findSubscription,
  hasOpenInvoice,
  insertInvoice,
  listInvoices,
  markInvoiceFailed,
  markOrgReadOnly,
  updateSubscription,
  type Subscription,
} from '../repositories/billing-records.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import { emailSubscriptionEnded } from './billing-email.js';
import { BillingError } from './billing-error.js';
import { startPaymentMethodUpdate, startSubscriptionCheckout, type Interval } from './billing.js';
import { ACTIVE_PROVIDER_KEY, isProviderEnabled } from './payment-providers.js';
import { MethodUpdateUnsupportedError } from './payments/provider.js';
import { getProvider } from './payments/registry.js';
import { countSeats } from './seats.js';

export type BillingState = 'trial' | 'active' | 'cancelling' | 'canceled' | 'payment_failed' | 'read_only';

function stateOf(sub: Subscription | undefined, org: { paymentFailedAt: Date | null; readOnlyAt: Date | null }) {
  if (sub && sub.status === 'active' && org.readOnlyAt) return 'read_only' as const;
  if (!sub) return org.readOnlyAt ? ('read_only' as const) : ('trial' as const);
  if (sub.status !== 'active') return org.readOnlyAt ? ('read_only' as const) : ('canceled' as const);
  if (org.paymentFailedAt) return 'payment_failed' as const;
  return sub.cancelAtPeriodEnd ? ('cancelling' as const) : ('active' as const);
}

/** Whether a customer can pay at all: staff have chosen a provider, it is switched on and set up on this server. */
async function canPay(db: Db): Promise<boolean> {
  const name = (await readSettingValues(db, [ACTIVE_PROVIDER_KEY]))[ACTIVE_PROVIDER_KEY] ?? '';
  if (!name || !(await isProviderEnabled(db, name))) return false;
  try {
    getProvider(name);
    return true;
  } catch {
    return false;
  }
}

function subscriptionView(sub: Subscription | undefined) {
  if (!sub) return null;
  return {
    interval: sub.interval,
    seats: sub.seats,
    unitPriceCents: sub.unitPriceCents,
    periodStart: sub.periodStart,
    periodEnd: sub.periodEnd,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    status: sub.status,
  };
}

function nextChargeCents(sub: Subscription | undefined, seats: number): number | null {
  if (!sub || sub.status !== 'active' || sub.cancelAtPeriodEnd) return null;
  return sub.unitPriceCents * Math.max(1, seats);
}

/** Everything the billing page shows. The seat count is today's; `subscription.seats` is what the period was billed for. */
export async function getBillingSummary(db: Db, orgId: string) {
  const [sub, org, seats, payable] = await Promise.all([
    findSubscription(db, orgId),
    findOrgPaymentState(db, orgId),
    countSeats(db, orgId),
    canPay(db),
  ]);
  const customer = sub ? await findBillingCustomer(db, { orgId, provider: sub.provider }) : undefined;
  const payment = { trialEndsAt: null, paymentFailedAt: null, readOnlyAt: null, ...org };
  return {
    state: stateOf(sub, payment),
    seats,
    trialEndsAt: payment.trialEndsAt,
    paymentFailedAt: payment.paymentFailedAt,
    readOnlyAt: payment.readOnlyAt,
    canPay: payable,
    hasSavedMethod: Boolean(customer?.methodRef),
    nextChargeCents: nextChargeCents(sub, seats),
    subscription: subscriptionView(sub),
  };
}

/** Invoices as the customer sees them: no provider references. */
export async function listCustomerInvoices(db: Db, orgId: string) {
  const rows = await listInvoices(db, orgId, 50);
  return rows.map((i) => ({
    id: i.id,
    kind: i.kind,
    status: i.status,
    interval: i.interval,
    seats: i.seats,
    amountCents: i.amountCents,
    periodStart: i.periodStart,
    periodEnd: i.periodEnd,
    createdAt: i.createdAt,
    paidAt: i.paidAt,
  }));
}

export async function startCheckoutForOrg(
  db: Db,
  input: { orgId: string; interval: Interval; email: string; returnUrl: string },
) {
  const sub = await findSubscription(db, input.orgId);
  if (sub?.status === 'active') throw new BillingError('This workspace already has a subscription.');
  if (await hasOpenInvoice(db, input.orgId)) {
    throw new BillingError('A payment is already waiting. Finish it, or try again in a few minutes.');
  }
  return startSubscriptionCheckout(db, input);
}

/**
 * A new payment page for the amount a failed charge left owing, for the same period and seats. This is also how a new card is
 * used when the provider cannot save one without a payment.
 */
export async function startPayAmountDue(
  db: Db,
  input: { orgId: string; email: string; returnUrl: string },
): Promise<{ url: string }> {
  const owed = await findOwedInvoice(db, input.orgId);
  if (!owed) throw new BillingError('There is nothing to pay.');
  if (await hasOpenInvoice(db, input.orgId)) {
    throw new BillingError('A payment is already waiting. Finish it, or try again in a few minutes.');
  }
  const name = (await readSettingValues(db, [ACTIVE_PROVIDER_KEY]))[ACTIVE_PROVIDER_KEY] ?? '';
  if (!name || !(await isProviderEnabled(db, name))) {
    throw new BillingError('Payments are not available right now. Ask ChannelOps support.');
  }
  const provider = getProvider(name);
  const invoice = await insertInvoice(db, {
    orgId: owed.orgId,
    subscriptionId: owed.subscriptionId,
    provider: provider.name,
    reference: `inv_${randomUUID()}`,
    kind: owed.kind,
    interval: owed.interval,
    seats: owed.seats,
    unitPriceCents: owed.unitPriceCents,
    amountCents: owed.amountCents,
    periodStart: owed.periodStart,
    periodEnd: owed.periodEnd,
  });
  try {
    return await provider.startCheckout({
      reference: invoice.reference,
      amountCents: invoice.amountCents,
      customerEmail: input.email,
      returnUrl: input.returnUrl,
    });
  } catch (err) {
    await markInvoiceFailed(db, invoice.id, 'The payment page could not be opened');
    throw err;
  }
}

export async function startMethodUpdateForOrg(db: Db, input: { orgId: string; returnUrl: string }) {
  try {
    return await startPaymentMethodUpdate(db, input);
  } catch (err) {
    if (err instanceof MethodUpdateUnsupportedError) throw new BillingError(err.message, 409, true);
    throw err;
  }
}

export async function setCancelAtPeriodEnd(db: Db, orgId: string, cancel: boolean): Promise<void> {
  const sub = await findSubscription(db, orgId);
  if (!sub || sub.status !== 'active') throw new BillingError('There is no subscription to change.');
  if (sub.cancelAtPeriodEnd === cancel) {
    throw new BillingError(cancel ? 'This subscription is already ending.' : 'This subscription is not ending.');
  }
  await db.transaction((tx) => updateSubscription(tx, orgId, { cancelAtPeriodEnd: cancel }));
}

/** The paid period of a cancelled subscription is over: nothing is charged, and sending stops until the customer pays again. */
export async function endSubscription(db: Db, orgId: string, now: Date): Promise<void> {
  await db.transaction((tx) => updateSubscription(tx, orgId, { status: 'canceled', cancelAtPeriodEnd: false }));
  if (await markOrgReadOnly(db, orgId, now)) await emailSubscriptionEnded(db, orgId);
}
