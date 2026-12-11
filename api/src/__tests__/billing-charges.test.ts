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

describe('a payment method update', () => {
  it('saves the new method the provider reports, matched by the update reference', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'cus_old', methodRef: 'mth_old' });
    await db.insert(subscriptions).values({
      orgId: org.orgId,
      provider: 'fake',
      interval: 'month',
      seats: 1,
      anchorDay: 1,
      unitPriceCents: 1000,
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 30 * DAY),
    });
    const { url } = await startPaymentMethodUpdate(db, {
      orgId: org.orgId,
      returnUrl: 'https://app.example.com/billing',
    });
    const reference = url.split('/method/')[1]!;
    await post([{ type: 'method_saved', eventId: 'ev-upd', reference, customerRef: 'cus_old', methodRef: 'mth_new' }]);
    expect(
      (await db.query.billingCustomers.findFirst({ where: eq(billingCustomers.orgId, org.orgId) }))?.methodRef,
    ).toBe('mth_new');
  });
});

describe('charges are taken once', () => {
  const periodStart = new Date(Date.now() - 15 * DAY);
  const periodEnd = new Date(Date.now() + 15 * DAY);

  async function subscribe(seats: number, end = periodEnd) {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'cus_1', methodRef: 'mth_1' });
    await db.insert(subscriptions).values({
      orgId: org.orgId,
      provider: 'fake',
      interval: 'month',
      seats,
      anchorDay: 1,
      unitPriceCents: 1000,
      periodStart,
      periodEnd: end,
    });
  }

  it('does not charge again for the same new seat while the first payment is still pending', async () => {
    await subscribe(1);
    members.push(await addTestMember(org, 'billing-pending-seat', 'space_operator'));
    provider.nextChargePending = true;
    expect(await chargeForAddedSeats(db, org.orgId, new Date())).toMatchObject({ ok: false });
    expect(await chargeForAddedSeats(db, org.orgId, new Date())).toMatchObject({ ok: false });
    expect(provider.charges).toHaveLength(1);
  });

  it('counts a seat once when the webhook for the same payment arrives after the charge call settled it', async () => {
    await subscribe(1);
    await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
    const before = (await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))!.seats;
    await db
      .update(subscriptions)
      .set({ seats: before - 1 })
      .where(eq(subscriptions.orgId, org.orgId))
      .catch(() => undefined);
    await chargeForAddedSeats(db, org.orgId, new Date());
    const charged = provider.charges.at(-1)!;
    const seatsAfterCharge = (await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))!
      .seats;
    await post([
      {
        type: 'payment_succeeded',
        eventId: 'ev-seat-twice',
        reference: charged.reference,
        providerPaymentId: 'pay_1',
        amountCents: charged.amountCents,
      },
    ]);
    expect((await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))?.seats).toBe(
      seatsAfterCharge,
    );
  });

  it('does not renew before the period ends, and does not renew twice while a renewal waits for its payment', async () => {
    await subscribe(1);
    expect(await renewSubscription(db, org.orgId, new Date())).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/not due/i),
    });
    await subscribe(1, new Date(Date.now() - 1000));
    provider.nextChargePending = true;
    const due = new Date();
    expect(await renewSubscription(db, org.orgId, due)).toMatchObject({ ok: false });
    expect(await renewSubscription(db, org.orgId, due)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/already waiting/i),
    });
    expect(provider.charges).toHaveLength(1);
  });

  it('keeps the billing day after a short month', () => {
    const jan31 = new Date('2026-01-31T10:00:00Z');
    const feb = addInterval(jan31, 'month', 31);
    expect(feb.toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(addInterval(feb, 'month', 31).toISOString().slice(0, 10)).toBe('2026-03-31');
  });

  it('says plainly when the discount leaves no price, and marks the invoice failed when the payment page cannot open', async () => {
    await setting('annual_discount_months', '12');
    await expect(
      startSubscriptionCheckout(db, {
        orgId: org.orgId,
        interval: 'year',
        email: 'o@example.com',
        returnUrl: 'https://x.test',
      }),
    ).rejects.toThrow(/price/i);
    await setting('annual_discount_months', '2');
    provider.checkoutFails = true;
    await expect(
      startSubscriptionCheckout(db, {
        orgId: org.orgId,
        interval: 'month',
        email: 'o@example.com',
        returnUrl: 'https://x.test',
      }),
    ).rejects.toThrow(/provider down/);
    const [latest] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.orgId, org.orgId))
      .orderBy(desc(invoices.createdAt))
      .limit(1);
    expect(latest?.status).toBe('failed');
  });
});
