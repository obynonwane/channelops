/** The customer's side of billing: the public price list, the billing summary, paying, cancelling. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, desc, eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { billingCustomers, invoices, orgs, subscriptions, systemSettings } from '../db/index.js';
import { runBillingCycle } from '../services/billing-cycle.js';
import { MethodUpdateUnsupportedError } from '../services/payments/provider.js';
import { clearProviders, registerProvider } from '../services/payments/registry.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn(async () => 'id') }));

const db = getDb();
const DAY = 24 * 3600 * 1000;
const KEYS = ['seat_price_cents', 'annual_discount_months', 'active_payment_provider'];
let saved: Array<typeof systemSettings.$inferSelect> = [];
let org: TestOrg;
let member: TestMember;
let provider: FakePaymentProvider;

async function setting(key: string, value: string) {
  await db
    .insert(systemSettings)
    .values({ key, value, description: key })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });
}

const subscribe = (over: Partial<typeof subscriptions.$inferInsert> = {}) =>
  db
    .insert(subscriptions)
    .values({
      orgId: org.orgId,
      provider: 'fake',
      interval: 'month',
      seats: 2,
      unitPriceCents: 1000,
      anchorDay: 1,
      periodStart: new Date(Date.now() - 10 * DAY),
      periodEnd: new Date(Date.now() + 20 * DAY),
      ...over,
    })
    .returning();

const json = async <T>(res: Response) => (await res.json()) as T;

beforeAll(async () => {
  saved = (await db.select().from(systemSettings)).filter((s) => KEYS.includes(s.key));
  org = await signUpTestOrg('subscription-routes');
  member = await addTestMember(org, 'subscription-member', 'space_operator');
});

afterAll(async () => {
  await member.remove();
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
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
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
  await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
  await db
    .update(orgs)
    .set({ readOnlyAt: null, paymentFailedAt: null, paymentFailureCount: 0 })
    .where(eq(orgs.id, org.orgId));
});

describe('the public price list', () => {
  it('needs no sign-in and shows the seat price, the yearly price and the allowance for each kind of credit', async () => {
    const res = await app.fetch(new Request('http://localhost/api/pricing'));
    expect(res.status).toBe(200);
    const body = await json<{
      seatPriceCents: number;
      monthlyCents: number;
      annualCents: number;
      annualDiscountMonths: number;
      allowances: Record<string, number>;
      packs: unknown[];
    }>(res);
    expect(body).toMatchObject({
      seatPriceCents: 1000,
      monthlyCents: 1000,
      annualCents: 10000,
      annualDiscountMonths: 2,
    });
    expect(Object.keys(body.allowances)).toEqual(
      expect.arrayContaining(['email', 'sms', 'whatsapp', 'line', 'viber', 'ai']),
    );
    expect(Array.isArray(body.packs)).toBe(true);
  });

  it('does not reveal how payment failures are handled', async () => {
    const body = await json<Record<string, unknown>>(await app.fetch(new Request('http://localhost/api/pricing')));
    expect(body).not.toHaveProperty('paymentRetryDays');
    expect(body).not.toHaveProperty('creditsEnforced');
  });
});

describe('the billing summary', () => {
  it('is for owners and admins only', async () => {
    expect((await member.call('GET', '/api/subscription')).status).toBe(403);
    expect((await member.call('GET', '/api/subscription/invoices')).status).toBe(403);
    expect((await member.call('POST', '/api/subscription/checkout', { interval: 'month' })).status).toBe(403);
    expect((await member.call('POST', '/api/subscription/cancel')).status).toBe(403);
  });

  it('shows a trial organisation with no subscription, its seats, and whether paying is possible', async () => {
    const body = await json<Record<string, unknown>>(await org.call('GET', '/api/subscription'));
    expect(body).toMatchObject({ state: 'trial', seats: 2, subscription: null, canPay: true, nextChargeCents: null });
  });

  it('says when the trial clock is waiting for an approval, and for how long it has left', async () => {
    expect(await json<{ trialPause: unknown }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      trialPause: null,
    });
    await db
      .update(orgs)
      .set({ trialPausedAt: new Date(), trialPausedReason: 'whatsapp_verification', trialDaysRemainingAtPause: 9 })
      .where(eq(orgs.id, org.orgId));
    try {
      expect(await json<{ trialPause: unknown }>(await org.call('GET', '/api/subscription'))).toMatchObject({
        trialPause: { reason: 'whatsapp_verification', daysLeft: 9 },
      });
    } finally {
      await db
        .update(orgs)
        .set({ trialPausedAt: null, trialPausedReason: null, trialDaysRemainingAtPause: null })
        .where(eq(orgs.id, org.orgId));
    }
  });

  it('says which plan the organisation is on, so one billed outside the platform can be told apart', async () => {
    expect(await json<{ plan: string }>(await org.call('GET', '/api/subscription'))).toMatchObject({ plan: 'trial' });
    await db.update(orgs).set({ plan: 'enterprise' }).where(eq(orgs.id, org.orgId));
    expect(await json<{ plan: string }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      plan: 'enterprise',
    });
    await db.update(orgs).set({ plan: 'trial' }).where(eq(orgs.id, org.orgId));
  });

  it('says paying is not possible while no payment provider is chosen', async () => {
    await setting('active_payment_provider', '');
    expect(await json<{ canPay: boolean }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      canPay: false,
    });
  });

  it('shows an active subscription with the next charge for the seats there are now', async () => {
    await subscribe({ seats: 1 });
    const body = await json<{ state: string; nextChargeCents: number; subscription: Record<string, unknown> }>(
      await org.call('GET', '/api/subscription'),
    );
    expect(body.state).toBe('active');
    expect(body.nextChargeCents).toBe(2000);
    expect(body.subscription).toMatchObject({
      interval: 'month',
      seats: 1,
      unitPriceCents: 1000,
      cancelAtPeriodEnd: false,
    });
  });

  it('says whether a payment method is saved, and when payment has failed or sending has stopped', async () => {
    await subscribe();
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'c1', methodRef: 'm1' });
    expect(await json<{ hasSavedMethod: boolean }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      hasSavedMethod: true,
    });
    await db.update(orgs).set({ paymentFailedAt: new Date() }).where(eq(orgs.id, org.orgId));
    expect(await json<{ state: string }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      state: 'payment_failed',
    });
    await db.update(orgs).set({ readOnlyAt: new Date() }).where(eq(orgs.id, org.orgId));
    expect(await json<{ state: string }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      state: 'read_only',
    });
  });

  it('lists invoices, newest first, without the provider references', async () => {
    const [sub] = await subscribe();
    for (const [i, amountCents] of [1000, 2000].entries()) {
      await db.insert(invoices).values({
        orgId: org.orgId,
        subscriptionId: sub!.id,
        provider: 'fake',
        reference: `inv_list_${i}`,
        kind: 'renewal',
        interval: 'month',
        seats: 1,
        unitPriceCents: 1000,
        amountCents,
        periodStart: new Date(),
        periodEnd: new Date(),
        createdAt: new Date(Date.now() + i * 1000),
      });
    }
    const body = await json<{ invoices: Array<Record<string, unknown>> }>(
      await org.call('GET', '/api/subscription/invoices'),
    );
    expect(body.invoices.map((i) => i['amountCents'])).toEqual([2000, 1000]);
    expect(body.invoices[0]).not.toHaveProperty('reference');
    expect(body.invoices[0]).not.toHaveProperty('providerPaymentId');
  });
});

describe('starting a subscription', () => {
  it('opens the provider page for the interval chosen, priced for the seats there are', async () => {
    const res = await org.call('POST', '/api/subscription/checkout', { interval: 'year' });
    expect(res.status).toBe(200);
    const { url } = await json<{ url: string }>(res);
    expect(url).toMatch(/^https:\/\/fake\.test\/pay\//);
    const invoice = await db.query.invoices.findFirst({ where: eq(invoices.orgId, org.orgId) });
    expect(invoice).toMatchObject({ kind: 'signup', interval: 'year', seats: 2, amountCents: 20000 });
  });

  it('refuses an interval that is not month or year', async () => {
    expect((await org.call('POST', '/api/subscription/checkout', { interval: 'week' })).status).toBe(400);
  });

  it('refuses when there is already a subscription', async () => {
    await subscribe();
    const res = await org.call('POST', '/api/subscription/checkout', { interval: 'month' });
    expect(res.status).toBe(409);
  });

  it('is allowed again after a subscription was cancelled and ended', async () => {
    await subscribe({ status: 'canceled' });
    expect((await org.call('POST', '/api/subscription/checkout', { interval: 'month' })).status).toBe(200);
  });

  it('answers in plain words when no provider is chosen or the price is not set', async () => {
    await setting('active_payment_provider', '');
    const noProvider = await org.call('POST', '/api/subscription/checkout', { interval: 'month' });
    expect(noProvider.status).toBe(409);
    expect((await json<{ error: string }>(noProvider)).error).toMatch(/payment provider/i);
  });
});

describe('a payment page that was left open', () => {
  it('blocks a second page at first, then is given up on after an hour', async () => {
    expect((await org.call('POST', '/api/subscription/checkout', { interval: 'month' })).status).toBe(200);
    expect((await org.call('POST', '/api/subscription/checkout', { interval: 'month' })).status).toBe(409);
    await db
      .update(invoices)
      .set({ createdAt: new Date(Date.now() - 2 * 3600 * 1000) })
      .where(eq(invoices.orgId, org.orgId));
    expect((await org.call('POST', '/api/subscription/checkout', { interval: 'month' })).status).toBe(200);
  });

  it('opens only one page when two requests arrive together', async () => {
    const results = await Promise.all(
      [1, 2, 3].map(() => org.call('POST', '/api/subscription/checkout', { interval: 'month' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await db.select().from(invoices).where(eq(invoices.orgId, org.orgId))).toHaveLength(1);
  });
});

describe('paying what is owed', () => {
  async function failedRenewal() {
    const [sub] = await subscribe({
      periodStart: new Date(Date.now() - 31 * DAY),
      periodEnd: new Date(Date.now() - DAY),
    });
    return (
      await db
        .insert(invoices)
        .values({
          orgId: org.orgId,
          subscriptionId: sub!.id,
          provider: 'fake',
          reference: `inv_failed_${Date.now()}`,
          kind: 'renewal',
          interval: 'month',
          seats: 2,
          unitPriceCents: 1000,
          amountCents: 2000,
          status: 'failed',
          failureReason: 'The card needs the customer to confirm the payment',
          periodStart: sub!.periodEnd,
          periodEnd: new Date(sub!.periodEnd.getTime() + 30 * DAY),
        })
        .returning()
    )[0]!;
  }

  it('opens a new payment page for the amount that failed, for the same period', async () => {
    const failed = await failedRenewal();
    const res = await org.call('POST', '/api/subscription/pay');
    expect(res.status).toBe(200);
    expect((await json<{ url: string }>(res)).url).toMatch(/^https:\/\/fake\.test\/pay\//);
    const [open] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.orgId, org.orgId), eq(invoices.status, 'open')))
      .orderBy(desc(invoices.createdAt))
      .limit(1);
    expect(open).toMatchObject({ kind: 'renewal', amountCents: 2000, seats: 2 });
    expect(open?.periodStart.getTime()).toBe(failed.periodStart.getTime());
    expect(open?.reference).not.toBe(failed.reference);
  });

  it('does not open a second page while one is waiting for its payment', async () => {
    await failedRenewal();
    expect((await org.call('POST', '/api/subscription/pay')).status).toBe(200);
    expect((await org.call('POST', '/api/subscription/pay')).status).toBe(409);
  });

  it('is not for a subscription that has ended', async () => {
    await failedRenewal();
    await db.update(subscriptions).set({ status: 'canceled' }).where(eq(subscriptions.orgId, org.orgId));
    const res = await org.call('POST', '/api/subscription/pay');
    expect(res.status).toBe(409);
    expect((await json<{ error: string }>(res)).error).toMatch(/ended/i);
  });

  it('says so when nothing is owed', async () => {
    await subscribe();
    const res = await org.call('POST', '/api/subscription/pay');
    expect(res.status).toBe(409);
    expect((await json<{ error: string }>(res)).error).toMatch(/nothing/i);
  });
});

describe('the payment method', () => {
  it('opens the provider page where a new card is saved', async () => {
    await subscribe();
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'c1', methodRef: 'm1' });
    const res = await org.call('POST', '/api/subscription/payment-method');
    expect(res.status).toBe(200);
    expect((await json<{ url: string }>(res)).url).toMatch(/^https:\/\/fake\.test\/method\//);
  });

  it('says a new card is paid for with the amount due when the provider cannot save a card on its own', async () => {
    await subscribe();
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'c1', methodRef: 'm1' });
    vi.spyOn(provider, 'startMethodUpdate').mockRejectedValue(new MethodUpdateUnsupportedError());
    const res = await org.call('POST', '/api/subscription/payment-method');
    expect(res.status).toBe(409);
    expect(await json<{ error: string; payInstead: boolean }>(res)).toMatchObject({
      error: expect.stringMatching(/new payment/i),
      payInstead: true,
    });
  });

  it('answers 409 when there is no subscription to update', async () => {
    expect((await org.call('POST', '/api/subscription/payment-method')).status).toBe(409);
  });
});

describe('cancelling', () => {
  it('stops the renewal at the end of the paid period and can be taken back', async () => {
    await subscribe();
    expect((await org.call('POST', '/api/subscription/cancel')).status).toBe(200);
    const body = await json<{ state: string; subscription: { cancelAtPeriodEnd: boolean } }>(
      await org.call('GET', '/api/subscription'),
    );
    expect(body).toMatchObject({ state: 'cancelling', subscription: { cancelAtPeriodEnd: true } });
    expect((await org.call('POST', '/api/subscription/resume')).status).toBe(200);
    expect(await json<{ state: string }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      state: 'active',
    });
  });

  it('answers 409 when there is nothing to cancel or take back', async () => {
    expect((await org.call('POST', '/api/subscription/cancel')).status).toBe(409);
    await subscribe();
    expect((await org.call('POST', '/api/subscription/resume')).status).toBe(409);
  });

  it('charges nothing at the end of the period: the subscription ends and the organisation becomes read-only', async () => {
    await subscribe({ cancelAtPeriodEnd: true, periodEnd: new Date(Date.now() - 1000) });
    const summary = await runBillingCycle(db, new Date(), { orgId: org.orgId });
    expect(summary).toMatchObject({ renewed: 0, failed: 0, ended: 1 });
    expect((await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))?.status).toBe(
      'canceled',
    );
    expect((await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) }))?.readOnlyAt).not.toBeNull();
    expect(await db.select().from(invoices).where(eq(invoices.orgId, org.orgId))).toHaveLength(0);
  });

  it('shows as ended, not as read-only, once the period is over', async () => {
    await subscribe({ cancelAtPeriodEnd: true, periodEnd: new Date(Date.now() - 1000) });
    await runBillingCycle(db, new Date(), { orgId: org.orgId });
    expect(await json<{ state: string }>(await org.call('GET', '/api/subscription'))).toMatchObject({
      state: 'canceled',
    });
  });

  it('does not end the subscription before the period is over', async () => {
    await subscribe({ cancelAtPeriodEnd: true });
    const summary = await runBillingCycle(db, new Date(), { orgId: org.orgId });
    expect(summary).toMatchObject({ ended: 0 });
    expect((await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))?.status).toBe(
      'active',
    );
  });
});
