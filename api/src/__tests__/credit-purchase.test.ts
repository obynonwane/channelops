/** Buying credit packs and the team usage view. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  billingCustomers,
  billingEvents,
  creditLedger,
  creditPacks,
  creditWallets,
  invoices,
  packPurchases,
  systemSettings,
} from '../db/index.js';
import { findOwedInvoice } from '../repositories/billing-records.js';
import { getWallet, grantCredits, refundCredits, spendCredits } from '../services/credits.js';
import { clearProviders, registerProvider } from '../services/payments/registry.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
const KEYS = ['seat_price_cents', 'annual_discount_months', 'active_payment_provider'];
let org: TestOrg;
let member: TestMember;
let provider: FakePaymentProvider;
let pack: typeof creditPacks.$inferSelect;
let saved: Array<typeof systemSettings.$inferSelect> = [];

async function setting(key: string, value: string) {
  await db
    .insert(systemSettings)
    .values({ key, value, description: key })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });
}

const json = async <T>(res: Response) => (await res.json()) as T;
const buy = (toUserId: string | null, packId = pack.id) =>
  org.call('POST', `/api/credits/packs/${packId}/buy`, { toUserId });

async function pay(
  reference: string,
  amountCents: number,
  eventId: string,
  method?: { customerRef: string; methodRef: string },
) {
  const paymentId = provider.recordPaid(reference, amountCents, undefined, method);
  const { rawBody, headers } = provider.signed([
    { type: 'payment_succeeded', eventId, reference, providerPaymentId: paymentId, amountCents },
  ]);
  const res = await app.fetch(
    new Request('http://localhost/webhooks/billing/fake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: rawBody,
    }),
  );
  expect(res.status).toBe(200);
  return paymentId;
}

const openInvoice = async () => (await db.select().from(invoices).where(eq(invoices.orgId, org.orgId)))[0]!;

beforeAll(async () => {
  saved = (await db.select().from(systemSettings)).filter((s) => KEYS.includes(s.key));
  org = await signUpTestOrg('credit-purchase');
  member = await addTestMember(org, 'credit-purchase-member', 'space_operator');
  pack = (
    await db
      .insert(creditPacks)
      .values({ creditType: 'sms', name: 'Test 500 texts', credits: 500, priceCents: 2500, active: true })
      .returning()
  )[0]!;
});

afterAll(async () => {
  await db.delete(billingEvents).where(eq(billingEvents.provider, 'fake'));
  await db.delete(creditPacks).where(eq(creditPacks.id, pack.id));
  await member.remove();
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
  await removeTestOrg(org);
  for (const s of saved) await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  clearProviders();
});

beforeEach(async () => {
  provider = new FakePaymentProvider();
  clearProviders();
  registerProvider(provider);
  await setting('active_payment_provider', 'fake');
  await setting('seat_price_cents', '1000');
  await setting('annual_discount_months', '2');
  await db.delete(billingEvents).where(eq(billingEvents.provider, 'fake'));
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
  await db.update(creditPacks).set({ active: true }).where(eq(creditPacks.id, pack.id));
});

describe('buying a pack', () => {
  it('is for owners and admins only', async () => {
    expect((await member.call('POST', `/api/credits/packs/${pack.id}/buy`, { toUserId: null })).status).toBe(403);
    expect((await member.call('GET', '/api/credits/team')).status).toBe(403);
  });

  it('opens the provider page and adds nothing until the payment is confirmed', async () => {
    const res = await buy(null);
    expect(res.status).toBe(200);
    expect((await json<{ url: string }>(res)).url).toMatch(/^https:\/\/fake\.test\/pay\//);
    const invoice = await openInvoice();
    expect(invoice).toMatchObject({ kind: 'pack', status: 'open', amountCents: 2500, interval: 'once' });
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 0 });
  });

  it('adds the credits to the shared reserve once the provider confirms, naming the provider and its payment id', async () => {
    await buy(null);
    const invoice = await openInvoice();
    const paymentId = await pay(invoice.reference, invoice.amountCents, 'ev-pack-1');
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 500 });
    const row = (await db.select().from(creditLedger).where(eq(creditLedger.orgId, org.orgId))).find(
      (r) => r.reason === 'purchase',
    );
    expect(row).toMatchObject({
      amount: 500,
      bucket: 'topup',
      reference: `fake:${paymentId}`,
      actorUserId: org.userId,
    });
  });

  it('adds them to one person when asked', async () => {
    await buy(member.userId);
    const invoice = await openInvoice();
    await pay(invoice.reference, invoice.amountCents, 'ev-pack-2');
    expect((await getWallet(db, org.orgId, member.userId, 'sms')).topup).toBe(500);
  });

  it('adds them once, however often the provider repeats itself', async () => {
    await buy(null);
    const invoice = await openInvoice();
    const before = (await getWallet(db, org.orgId, null, 'sms')).topup;
    await pay(invoice.reference, invoice.amountCents, 'ev-pack-3');
    await pay(invoice.reference, invoice.amountCents, 'ev-pack-4');
    expect((await getWallet(db, org.orgId, null, 'sms')).topup).toBe(before + 500);
  });

  it('adds nothing when the amount paid is not the price', async () => {
    await buy(null);
    const invoice = await openInvoice();
    const before = (await getWallet(db, org.orgId, null, 'sms')).topup;
    provider.recordPaid(invoice.reference, 100);
    const { rawBody, headers } = provider.signed([
      {
        type: 'payment_succeeded',
        eventId: 'ev-pack-5',
        reference: invoice.reference,
        providerPaymentId: 'p',
        amountCents: 100,
      },
    ]);
    await app.fetch(
      new Request('http://localhost/webhooks/billing/fake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: rawBody,
      }),
    );
    expect((await getWallet(db, org.orgId, null, 'sms')).topup).toBe(before);
  });

  it('does not replace the card saved for renewals', async () => {
    await buy(null);
    const invoice = await openInvoice();
    await pay(invoice.reference, invoice.amountCents, 'ev-pack-6', { customerRef: 'c9', methodRef: 'm9' });
    expect(await db.select().from(billingCustomers).where(eq(billingCustomers.orgId, org.orgId))).toHaveLength(0);
  });

  it('refuses a pack that is not for sale, a person outside the team, and a second page while one is open', async () => {
    await db.update(creditPacks).set({ active: false }).where(eq(creditPacks.id, pack.id));
    expect((await buy(null)).status).toBe(404);
    await db.update(creditPacks).set({ active: true }).where(eq(creditPacks.id, pack.id));
    expect((await buy('00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await buy(null)).status).toBe(200);
    expect((await buy(null)).status).toBe(409);
    expect((await org.call('POST', '/api/credits/packs/abc/buy', { toUserId: null })).status).toBe(404);
  });

  it('does not block paying the subscription, and the subscription does not block a pack', async () => {
    await buy(null);
    expect((await org.call('POST', '/api/subscription/checkout', { interval: 'month' })).status).not.toBe(409);
    await db.delete(packPurchases).where(eq(packPurchases.orgId, org.orgId));
    await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
    await org.call('POST', '/api/subscription/checkout', { interval: 'month' });
    expect((await buy(null)).status).toBe(200);
  });
});

describe('team usage', () => {
  it('shows the reserve, each person, what they spent in the last 30 days, and the requests waiting', async () => {
    await grantCredits(db, {
      orgId: org.orgId,
      userId: member.userId,
      type: 'email',
      bucket: 'topup',
      amount: 100,
      reason: 'gift',
    });
    await spendCredits(db, {
      orgId: org.orgId,
      userId: member.userId,
      type: 'email',
      amount: 30,
      reference: 'usage-1',
    });
    await org.call('POST', '/api/credits/requests', { type: 'sms', amount: 5, note: null });
    const body = await json<{
      pendingRequests: number;
      windowDays: number;
      reserve: Array<{ type: string }>;
      members: Array<{ id: string; wallets: Array<{ type: string; topup: number }>; spent: Record<string, number> }>;
    }>(await org.call('GET', '/api/credits/team'));
    expect(body.windowDays).toBe(30);
    expect(body.reserve.map((w) => w.type)).toEqual(expect.arrayContaining(['email', 'sms']));
    const mine = body.members.find((m) => m.id === member.userId)!;
    expect(mine.wallets.find((w) => w.type === 'email')?.topup).toBe(70);
    expect(mine.spent['email']).toBe(30);
    expect(body.members.map((m) => m.id)).toContain(org.userId);
  });

  it('counts a refund against what was spent', async () => {
    await grantCredits(db, {
      orgId: org.orgId,
      userId: member.userId,
      type: 'line',
      bucket: 'topup',
      amount: 50,
      reason: 'gift',
    });
    await spendCredits(db, { orgId: org.orgId, userId: member.userId, type: 'line', amount: 20, reference: 'usage-r' });
    await refundCredits(db, { orgId: org.orgId, userId: member.userId, type: 'line', reference: 'usage-r' });
    const body = await json<{ members: Array<{ id: string; spent: Record<string, number> }> }>(
      await org.call('GET', '/api/credits/team'),
    );
    expect(body.members.find((m) => m.id === member.userId)?.spent['line']).toBe(0);
  });

  it('leaves out people who have left', async () => {
    await db.execute(sql`UPDATE users SET deactivated_at = now() WHERE id = ${member.userId}`);
    const body = await json<{ members: Array<{ id: string }> }>(await org.call('GET', '/api/credits/team'));
    expect(body.members.map((m) => m.id)).not.toContain(member.userId);
    await db.execute(sql`UPDATE users SET deactivated_at = NULL WHERE id = ${member.userId}`);
  });
});

describe('a pack and the rest of billing', () => {
  it('does not hide an unpaid renewal: a paid pack is not a payment of the plan', async () => {
    const base = {
      orgId: org.orgId,
      provider: 'fake',
      interval: 'month',
      seats: 1,
      unitPriceCents: 1000,
      amountCents: 1000,
      periodStart: new Date(),
      periodEnd: new Date(),
    };
    await db.insert(invoices).values({ ...base, reference: 'owed-renewal', kind: 'renewal', status: 'failed' });
    await db.insert(invoices).values({
      ...base,
      reference: 'paid-pack',
      kind: 'pack',
      status: 'paid',
      createdAt: new Date(Date.now() + 1000),
    });
    expect((await findOwedInvoice(db, org.orgId))?.reference).toBe('owed-renewal');
  });

  it('goes to the shared reserve when the person it was bought for has left before the payment', async () => {
    await buy(member.userId);
    const invoice = await openInvoice();
    await db.execute(sql`UPDATE users SET deactivated_at = now() WHERE id = ${member.userId}`);
    const before = (await getWallet(db, org.orgId, null, 'sms')).topup;
    const memberBefore = (await getWallet(db, org.orgId, member.userId, 'sms')).topup;
    await pay(invoice.reference, invoice.amountCents, `ev-left-${Date.now()}`);
    await db.execute(sql`UPDATE users SET deactivated_at = NULL WHERE id = ${member.userId}`);
    expect((await getWallet(db, org.orgId, null, 'sms')).topup).toBe(before + 500);
    expect((await getWallet(db, org.orgId, member.userId, 'sms')).topup).toBe(memberBefore);
  });

  it('does not replace the saved card when the provider reports a card saved for a pack payment', async () => {
    await buy(null);
    const invoice = await openInvoice();
    const { rawBody, headers } = provider.signed([
      {
        type: 'method_saved',
        eventId: `ev-ms-${Date.now()}`,
        reference: invoice.reference,
        customerRef: 'c1',
        methodRef: 'm1',
      },
    ]);
    await app.fetch(
      new Request('http://localhost/webhooks/billing/fake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: rawBody,
      }),
    );
    expect(await db.select().from(billingCustomers).where(eq(billingCustomers.orgId, org.orgId))).toHaveLength(0);
  });

  it('frees the slot when the payment fails, and when the page was left open for an hour; a late payment still settles', async () => {
    await buy(null);
    const first = await openInvoice();
    provider.recordFailed(first.reference);
    const failed = provider.signed([
      { type: 'payment_failed', eventId: `ev-pf-${Date.now()}`, reference: first.reference, reason: 'declined' },
    ]);
    await app.fetch(
      new Request('http://localhost/webhooks/billing/fake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...failed.headers },
        body: failed.rawBody,
      }),
    );
    expect((await openInvoice()).status).toBe('failed');
    expect((await buy(null)).status).toBe(200);
    await db
      .update(invoices)
      .set({ createdAt: new Date(Date.now() - 2 * 3600 * 1000) })
      .where(eq(invoices.status, 'open'));
    expect((await buy(null)).status).toBe(200);
    const [expired] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.failureReason, 'The payment page was not used'));
    const before = (await getWallet(db, org.orgId, null, 'sms')).topup;
    await pay(expired!.reference, expired!.amountCents, `ev-late-${Date.now()}`);
    expect((await getWallet(db, org.orgId, null, 'sms')).topup).toBe(before + 500);
  });
});
