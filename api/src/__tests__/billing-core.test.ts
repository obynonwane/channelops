import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { desc, eq, inArray } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { billingCustomers, billingEvents, invoices, orgs, subscriptions, systemSettings } from '../db/index.js';
import {
  addInterval,
  chargeForAddedSeats,
  periodPriceCents,
  proratedChargeCents,
  renewSubscription,
  startPaymentMethodUpdate,
  startSubscriptionCheckout,
} from '../services/billing.js';
import { clearProviders, registerProvider } from '../services/payments/registry.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
const KEYS = ['seat_price_cents', 'annual_discount_months', 'active_payment_provider'];
const DAY = 24 * 3600 * 1000;
let saved: Array<typeof systemSettings.$inferSelect> = [];
let org: TestOrg;
let provider: FakePaymentProvider;
const members: TestMember[] = [];

async function setting(key: string, value: string) {
  await db
    .insert(systemSettings)
    .values({ key, value, description: key })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });
}

beforeAll(async () => {
  saved = (await db.select().from(systemSettings)).filter((s) => KEYS.includes(s.key));
  org = await signUpTestOrg('billing-core');
});

afterAll(async () => {
  for (const m of members) await m.remove();
  await db.delete(billingEvents).where(eq(billingEvents.provider, 'fake'));
  await removeTestOrg(org);
  for (const s of saved) await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  clearProviders();
});

beforeEach(async () => {
  provider = new FakePaymentProvider();
  clearProviders();
  registerProvider(provider);
  await setting('seat_price_cents', '1000');
  await setting('annual_discount_months', '2');
  await setting('active_payment_provider', 'fake');
});

async function post(events: Parameters<FakePaymentProvider['signed']>[0], headers?: Record<string, string>) {
  const { rawBody, headers: signedHeaders } = provider.signed(events);
  return app.fetch(
    new Request('http://localhost/webhooks/billing/fake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(headers ?? signedHeaders) },
      body: rawBody,
    }),
  );
}

describe('prices', () => {
  it('prices a month as the seat price and a year as twelve months minus the discount months', () => {
    expect(periodPriceCents({ seatPriceCents: 1000, annualDiscountMonths: 2 }, 'month')).toBe(1000);
    expect(periodPriceCents({ seatPriceCents: 1000, annualDiscountMonths: 2 }, 'year')).toBe(10000);
  });

  it('charges a seat added part-way through a period for the days that are left', () => {
    const periodStart = new Date('2026-12-01T00:00:00Z');
    const periodEnd = new Date('2026-12-31T00:00:00Z');
    const at = (day: number) => new Date(periodStart.getTime() + day * DAY);
    const base = { unitPriceCents: 1000, periodStart, periodEnd, seats: 1 };
    expect(proratedChargeCents({ ...base, now: at(15) })).toBe(500);
    expect(proratedChargeCents({ ...base, now: at(15), seats: 3 })).toBe(1500);
    expect(proratedChargeCents({ ...base, now: at(0) })).toBe(1000);
    expect(proratedChargeCents({ ...base, now: periodEnd })).toBe(0);
  });
});

describe('starting a subscription', () => {
  it('opens an invoice for the first period with our reference, and sends the customer to the provider', async () => {
    const { url, invoiceId } = await startSubscriptionCheckout(db, {
      orgId: org.orgId,
      interval: 'month',
      email: 'owner@example.com',
      returnUrl: 'https://app.example.com/billing',
    });
    expect(url).toMatch(/^https:\/\/fake\.test\/pay\//);
    const invoice = await db.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) });
    expect(invoice).toMatchObject({
      kind: 'signup',
      status: 'open',
      provider: 'fake',
      seats: 1,
      unitPriceCents: 1000,
      amountCents: 1000,
    });
    expect(url).toContain(invoice?.reference ?? 'missing');
  });

  it('refuses when no provider has been chosen, and charges nothing', async () => {
    await setting('active_payment_provider', '');
    await expect(
      startSubscriptionCheckout(db, {
        orgId: org.orgId,
        interval: 'month',
        email: 'o@example.com',
        returnUrl: 'https://x.test',
      }),
    ).rejects.toThrow(/payment provider/i);
  });

  it('refuses when staff have not set a price', async () => {
    await setting('seat_price_cents', '0');
    await expect(
      startSubscriptionCheckout(db, {
        orgId: org.orgId,
        interval: 'month',
        email: 'o@example.com',
        returnUrl: 'https://x.test',
      }),
    ).rejects.toThrow(/price/i);
  });
});

describe('payments that arrive by webhook', () => {
  async function openSignup(interval: 'month' | 'year' = 'month') {
    const { invoiceId } = await startSubscriptionCheckout(db, {
      orgId: org.orgId,
      interval,
      email: 'owner@example.com',
      returnUrl: 'https://app.example.com/billing',
    });
    return (await db.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) }))!;
  }

  it('turns a confirmed payment into a subscription, and the organisation onto the seat plan', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_abc');
    const res = await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-1',
        reference: invoice.reference,
        providerPaymentId: 'pay_abc',
        amountCents: invoice.amountCents,
      },
    ]);
    expect(res.status).toBe(200);
    const paid = await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) });
    expect(paid).toMatchObject({ status: 'paid', providerPaymentId: 'pay_abc' });
    const sub = await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) });
    expect(sub).toMatchObject({
      status: 'active',
      provider: 'fake',
      interval: 'month',
      seats: 1,
      unitPriceCents: 1000,
    });
    expect((sub!.periodEnd.getTime() - sub!.periodStart.getTime()) / DAY).toBeGreaterThanOrEqual(28);
    const row = await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) });
    expect(row).toMatchObject({ plan: 'seat', paymentFailedAt: null });
    expect(row?.subscriptionRenewsAt?.getTime()).toBe(sub!.periodEnd.getTime());
  });

  it('handles the same event once, however many times the provider sends it', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_once');
    const event = {
      type: 'payment_succeeded' as const,
      eventId: 'ev-once',
      reference: invoice.reference,
      providerPaymentId: 'pay_once',
      amountCents: invoice.amountCents,
    };
    expect((await post([event])).status).toBe(200);
    const first = await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) });
    expect((await post([event])).status).toBe(200);
    const second = await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) });
    expect(second?.periodEnd.getTime()).toBe(first?.periodEnd.getTime());
    const stored = await db
      .select()
      .from(billingEvents)
      .where(inArray(billingEvents.eventId, ['ev-once']));
    expect(stored).toHaveLength(1);
  });

  it('stores nothing for a payment the provider does not confirm yet, and settles it when the provider sends it again', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    const event = {
      type: 'payment_succeeded' as const,
      eventId: 'ev-late',
      reference: invoice.reference,
      providerPaymentId: 'pay_late',
      amountCents: invoice.amountCents,
    };
    expect((await post([event])).status).toBe(503);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('open');
    expect(await db.select().from(billingEvents).where(eq(billingEvents.eventId, 'ev-late'))).toHaveLength(0);
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_late');
    expect((await post([event])).status).toBe(200);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('paid');
  });

  it('settles a payment that succeeds after an earlier attempt on the same checkout failed', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    await post([
      { type: 'payment_failed', eventId: 'ev-first-try', reference: invoice.reference, reason: 'Card declined' },
    ]);
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_retry');
    await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-second-try',
        reference: invoice.reference,
        providerPaymentId: 'pay_retry',
        amountCents: invoice.amountCents,
      },
    ]);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('paid');
    expect(await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) })).toBeDefined();
  });

  it('keeps an Enterprise organisation on its plan when it pays', async () => {
    await db.update(orgs).set({ plan: 'enterprise' }).where(eq(orgs.id, org.orgId));
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_ent');
    await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-ent',
        reference: invoice.reference,
        providerPaymentId: 'pay_ent',
        amountCents: invoice.amountCents,
      },
    ]);
    expect((await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) }))?.plan).toBe('enterprise');
    await db.update(orgs).set({ plan: 'trial' }).where(eq(orgs.id, org.orgId));
  });

  it('marks a fully refunded invoice refunded', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_ref');
    await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-paid-ref',
        reference: invoice.reference,
        providerPaymentId: 'pay_ref',
        amountCents: invoice.amountCents,
      },
    ]);
    await post([
      {
        type: 'refund_completed',
        eventId: 'ev-refund',
        reference: invoice.reference,
        providerPaymentId: 'pay_ref',
        amountCents: invoice.amountCents,
      },
    ]);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('refunded');
  });

  it('gives nothing when the confirmed amount is not the invoice amount', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents - 1, 'pay_short');
    await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-short',
        reference: invoice.reference,
        providerPaymentId: 'pay_short',
        amountCents: invoice.amountCents,
      },
    ]);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('open');
  });

  it('marks the invoice failed when the payment fails', async () => {
    const invoice = await openSignup();
    provider.recordFailed(invoice.reference);
    await post([{ type: 'payment_failed', eventId: 'ev-fail', reference: invoice.reference, reason: 'Card declined' }]);
    expect(await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) })).toMatchObject({
      status: 'failed',
      failureReason: 'Card declined',
    });
  });

  it('does not mark an invoice failed on a failure the provider does not confirm', async () => {
    const invoice = await openSignup();
    await post([
      { type: 'payment_failed', eventId: 'ev-forged', reference: invoice.reference, reason: 'Card declined' },
    ]);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('open');
  });

  it('keeps the saved payment method the provider reports', async () => {
    const invoice = await openSignup();
    await post([
      {
        type: 'method_saved',
        eventId: 'ev-method',
        reference: invoice.reference,
        customerRef: 'cus_9',
        methodRef: 'mth_9',
      },
    ]);
    expect(await db.query.billingCustomers.findFirst({ where: eq(billingCustomers.orgId, org.orgId) })).toMatchObject({
      provider: 'fake',
      customerRef: 'cus_9',
      methodRef: 'mth_9',
    });
  });

  it('keeps the saved payment method that the confirming lookup reports, for a provider whose webhook does not carry it', async () => {
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_card', {
      customerRef: 'buyer@example.com',
      methodRef: 'tok_1',
    });
    await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-card',
        reference: invoice.reference,
        providerPaymentId: 'pay_card',
        amountCents: invoice.amountCents,
      },
    ]);
    expect(await db.query.billingCustomers.findFirst({ where: eq(billingCustomers.orgId, org.orgId) })).toMatchObject({
      customerRef: 'buyer@example.com',
      methodRef: 'tok_1',
    });
  });

  it('refuses a webhook with a bad signature and changes nothing', async () => {
    const invoice = await openSignup();
    provider.recordPaid(invoice.reference, invoice.amountCents, 'pay_bad');
    const res = await post(
      [
        {
          type: 'payment_succeeded',
          eventId: 'ev-bad',
          reference: invoice.reference,
          providerPaymentId: 'pay_bad',
          amountCents: invoice.amountCents,
        },
      ],
      { 'x-fake-signature': 'deadbeef' },
    );
    expect(res.status).toBe(400);
    expect((await db.query.invoices.findFirst({ where: eq(invoices.id, invoice.id) }))?.status).toBe('open');
  });

  it('answers 404 for a provider that is not set up', async () => {
    const res = await app.fetch(
      new Request('http://localhost/webhooks/billing/nobody', { method: 'POST', body: '[]' }),
    );
    expect(res.status).toBe(404);
  });
});

describe('seats and renewals', () => {
  const periodStart = new Date(Date.now() - 15 * DAY);
  const periodEnd = new Date(Date.now() + 15 * DAY);

  async function subscribe(interval: 'month' | 'year', seats: number) {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'cus_1', methodRef: 'mth_1' });
    const [sub] = await db
      .insert(subscriptions)
      .values({
        orgId: org.orgId,
        provider: 'fake',
        interval,
        seats,
        unitPriceCents: interval === 'month' ? 1000 : 10000,
        anchorDay: periodEnd.getUTCDate(),
        periodStart,
        periodEnd,
      })
      .returning();
    return sub!;
  }

  it('charges the remaining share of the period for a seat added part-way through, and counts it', async () => {
    await subscribe('month', 1);
    members.push(await addTestMember(org, 'billing-seat-1', 'space_operator'));
    const result = await chargeForAddedSeats(db, org.orgId, new Date());
    expect(result).toMatchObject({ ok: true, chargedCents: 500 });
    expect(provider.charges).toHaveLength(1);
    expect(provider.charges[0]).toMatchObject({ amountCents: 500, customerRef: 'cus_1', methodRef: 'mth_1' });
    expect((await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))?.seats).toBe(2);
    expect(
      await db.query.invoices.findFirst({ where: eq(invoices.reference, provider.charges[0]!.reference) }),
    ).toMatchObject({
      kind: 'seat_added',
      status: 'paid',
      seats: 1,
      amountCents: 500,
    });
  });

  it('charges nothing when no seat was added, and nothing for a removal until the period ends', async () => {
    await subscribe('month', 3);
    const result = await chargeForAddedSeats(db, org.orgId, new Date());
    expect(result).toMatchObject({ ok: true, chargedCents: 0 });
    expect(provider.charges).toHaveLength(0);
    expect((await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))?.seats).toBe(3);
  });

  it('renews a monthly subscription for the seats there are now, at the price it was created with', async () => {
    await subscribe('month', 3);
    await setting('seat_price_cents', '5000');
    const result = await renewSubscription(db, org.orgId, periodEnd);
    expect(result).toMatchObject({ ok: true });
    expect(provider.charges[0]!.amountCents).toBe(2 * 1000);
    const sub = await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) });
    expect(sub).toMatchObject({ seats: 2 });
    expect(sub!.periodStart.getTime()).toBe(periodEnd.getTime());
    expect((sub!.periodEnd.getTime() - sub!.periodStart.getTime()) / DAY).toBeGreaterThanOrEqual(28);
  });

  it('renews an annual subscription for a year at the annual price', async () => {
    await subscribe('year', 2);
    const result = await renewSubscription(db, org.orgId, periodEnd);
    expect(result).toMatchObject({ ok: true });
    expect(provider.charges[0]!.amountCents).toBe(2 * 10000);
    const sub = await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) });
    expect((sub!.periodEnd.getTime() - sub!.periodStart.getTime()) / DAY).toBeGreaterThanOrEqual(365);
  });

  it('leaves the subscription as it was when the charge fails, and records why', async () => {
    const before = await subscribe('month', 2);
    provider.nextChargeFails = 'Card declined';
    const result = await renewSubscription(db, org.orgId, periodEnd);
    expect(result).toMatchObject({ ok: false, reason: 'Card declined' });
    const sub = await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) });
    expect(sub?.periodEnd.getTime()).toBe(before.periodEnd.getTime());
    const failed = await db.query.invoices.findFirst({ where: eq(invoices.reference, provider.charges[0]!.reference) });
    expect(failed).toMatchObject({ kind: 'renewal', status: 'failed', failureReason: 'Card declined' });
  });
});
