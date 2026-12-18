/** Staff choose which payment company new checkouts use, and switch one off only when it is safe. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminAuditLog, billingCustomers, invoices, orgs, subscriptions, systemSettings, users } from '../db/index.js';
import { runBillingCycle } from '../services/billing-cycle.js';
import { chargeForAddedSeats, startPaymentMethodUpdate, startSubscriptionCheckout } from '../services/billing.js';
import { clearProviders, registerProvider } from '../services/payments/registry.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const sent = vi.hoisted(() => [] as { to: string; subject: string }[]);
vi.mock('../services/mailer.js', () => ({
  sendEmail: vi.fn(async (payload: { to: string; subject: string }) => {
    sent.push(payload);
    return 'id';
  }),
}));

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const ACTOR = 'ops@providers.test';
const KEYS = ['active_payment_provider', 'disabled_payment_providers', 'seat_price_cents'];
const db = getDb();
const DAY = 24 * 3600 * 1000;
let saved: Array<typeof systemSettings.$inferSelect> = [];
let org: TestOrg;
let alpha: FakePaymentProvider;
let beta: FakePaymentProvider;

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Admin-Email': ACTOR },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown) => call(method, path, SUPER, body);

async function setting(key: string, value: string) {
  await db
    .insert(systemSettings)
    .values({ key, value, description: key })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });
}

async function subscribeOn(provider: string, periodEnd: Date) {
  await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
  await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
  await db.insert(billingCustomers).values({ orgId: org.orgId, provider, customerRef: 'cus_1', methodRef: 'mth_1' });
  await db.insert(subscriptions).values({
    orgId: org.orgId,
    provider,
    interval: 'month',
    seats: 1,
    anchorDay: 1,
    unitPriceCents: 1000,
    periodStart: new Date(periodEnd.getTime() - 30 * DAY),
    periodEnd,
  });
}

type Overview = { providers: { name: string; active: boolean; enabled: boolean; subscriptions: number }[] };
const overview = async () => (await (await asSuper('GET', '/admin/payment-providers')).json()) as Overview;
const entry = async (name: string) => (await overview()).providers.find((p) => p.name === name)!;

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  saved = (await db.select().from(systemSettings)).filter((s) => KEYS.includes(s.key));
  org = await signUpTestOrg('providers-a');
  await db.update(users).set({ orgRole: 'org_owner' }).where(eq(users.id, org.userId));
});

afterAll(async () => {
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await removeTestOrg(org);
  for (const s of saved) await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
  clearProviders();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  sent.length = 0;
  alpha = new FakePaymentProvider('alpha');
  beta = new FakePaymentProvider('beta');
  clearProviders();
  registerProvider(alpha);
  registerProvider(beta);
  await setting('active_payment_provider', 'alpha');
  await setting('disabled_payment_providers', '');
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
  await db
    .update(orgs)
    .set({ paymentFailedAt: null, paymentFailureCount: 0, readOnlyAt: null })
    .where(eq(orgs.id, org.orgId));
});

describe('the provider overview', () => {
  it('lists each provider that is set up, which one is active, and how many subscriptions use it', async () => {
    await subscribeOn('beta', new Date(Date.now() + 10 * DAY));
    const alphaRow = await entry('alpha');
    const betaRow = await entry('beta');
    expect(alphaRow).toMatchObject({ active: true, enabled: true });
    expect(betaRow).toMatchObject({ active: false, enabled: true });
    expect(betaRow.subscriptions).toBeGreaterThanOrEqual(1);
  });

  it('can be read by support staff but changed only by a super admin', async () => {
    expect((await call('GET', '/admin/payment-providers', SUPPORT)).status).toBe(200);
    const res = await call('PUT', '/admin/payment-providers/active', SUPPORT, { provider: 'beta', reason: 'x' });
    expect(res.status).toBe(403);
    expect((await entry('alpha')).active).toBe(true);
  });
});

describe('choosing the active provider', () => {
  it('moves new checkouts to the chosen provider and writes an audit entry with the reason', async () => {
    const res = await asSuper('PUT', '/admin/payment-providers/active', { provider: 'beta', reason: 'new contract' });
    expect(res.status).toBe(200);
    expect((await entry('beta')).active).toBe(true);
    await setting('seat_price_cents', '1000');
    const { url } = await startSubscriptionCheckout(db, {
      orgId: org.orgId,
      interval: 'month',
      email: 'o@example.com',
      returnUrl: 'https://app.example.com',
    });
    expect(url).toContain('fake.test/pay/');
    const invoice = await db.query.invoices.findFirst({ where: eq(invoices.orgId, org.orgId) });
    expect(invoice?.provider).toBe('beta');
    const audit = await db.query.adminAuditLog.findMany({ where: eq(adminAuditLog.action, 'payment_provider.active') });
    expect(audit.some((a) => a.reason === 'new contract' && a.actorEmail === ACTOR)).toBe(true);
  });

  it('refuses a provider that is not set up, or one that is switched off', async () => {
    const unknown = await asSuper('PUT', '/admin/payment-providers/active', { provider: 'nope', reason: 'x' });
    expect(unknown.status).toBe(400);
    await setting('disabled_payment_providers', 'beta');
    const off = await asSuper('PUT', '/admin/payment-providers/active', { provider: 'beta', reason: 'x' });
    expect(off.status).toBe(400);
    expect((await entry('alpha')).active).toBe(true);
  });

  it('refuses a checkout when the active provider has been switched off', async () => {
    await setting('disabled_payment_providers', 'alpha');
    await expect(
      startSubscriptionCheckout(db, {
        orgId: org.orgId,
        interval: 'month',
        email: 'o@example.com',
        returnUrl: 'https://x',
      }),
    ).rejects.toThrow(/switched off|no payment provider/i);
  });
});

describe('switching a provider off', () => {
  const disable = (name: string, body: Record<string, unknown> = {}) =>
    asSuper('PUT', `/admin/payment-providers/${name}/enabled`, { enabled: false, reason: 'closing it', ...body });

  it('is allowed when no subscription uses it', async () => {
    expect((await disable('beta')).status).toBe(200);
    expect((await entry('beta')).enabled).toBe(false);
  });

  it('is refused for the active provider, so staff switch the active one first', async () => {
    const res = await disable('alpha');
    expect(res.status).toBe(409);
    expect((await entry('alpha')).enabled).toBe(true);
  });

  it('names the number of subscriptions affected, and needs that number back before it goes ahead', async () => {
    await subscribeOn('beta', new Date(Date.now() + 10 * DAY));
    const count = (await entry('beta')).subscriptions;
    const refused = await disable('beta');
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string; subscriptions: number }).subscriptions).toBe(count);
    const wrong = await disable('beta', { confirmSubscriptions: count + 1 });
    expect(wrong.status).toBe(409);
    expect((await entry('beta')).enabled).toBe(true);
    const ok = await disable('beta', { confirmSubscriptions: count });
    expect(ok.status).toBe(200);
    expect((await entry('beta')).enabled).toBe(false);
  });

  it('can be undone', async () => {
    await disable('beta');
    const res = await asSuper('PUT', '/admin/payment-providers/beta/enabled', { enabled: true, reason: 'back on' });
    expect(res.status).toBe(200);
    expect((await entry('beta')).enabled).toBe(true);
  });
});

describe('a renewal on a provider that is switched off', () => {
  it('takes the normal failure path: recorded, the owner is told, and nothing is charged', async () => {
    await subscribeOn('beta', new Date(Date.now() - 3600_000));
    await setting('disabled_payment_providers', 'beta');
    await runBillingCycle(db, new Date(), { orgId: org.orgId, retryDays: [1, 3], graceDays: 14 });
    expect(beta.charges).toHaveLength(0);
    const row = await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) });
    expect(row?.paymentFailureCount).toBe(1);
    expect(sent.length).toBeGreaterThan(0);
  });

  it('is charged as usual while the provider is on', async () => {
    await subscribeOn('beta', new Date(Date.now() - 3600_000));
    await runBillingCycle(db, new Date(), { orgId: org.orgId, retryDays: [1, 3], graceDays: 14 });
    expect(beta.charges).toHaveLength(1);
  });
});

describe('the rest of the system respects a switched-off provider', () => {
  it('charges nothing for added seats on a provider that is switched off', async () => {
    await subscribeOn('beta', new Date(Date.now() + 10 * DAY));
    const member = await addTestMember(org, 'providers-seat', 'space_operator');
    await setting('disabled_payment_providers', 'beta');
    try {
      const outcome = await chargeForAddedSeats(db, org.orgId, new Date());
      expect(outcome.ok).toBe(false);
      expect(beta.charges).toHaveLength(0);
    } finally {
      await member.remove();
    }
  });

  it('tells the customer to start a new payment, not to update the card, when the provider is off', async () => {
    await subscribeOn('beta', new Date(Date.now() - 3600_000));
    await setting('disabled_payment_providers', 'beta');
    await runBillingCycle(db, new Date(), { orgId: org.orgId, retryDays: [1, 3], graceDays: 14 });
    expect(sent.map((m) => m.subject)).toContain('Start a new payment to keep your plan');
  });

  it('does not open a card update page for a provider that is switched off', async () => {
    await subscribeOn('beta', new Date(Date.now() + 10 * DAY));
    await setting('disabled_payment_providers', 'beta');
    await expect(startPaymentMethodUpdate(db, { orgId: org.orgId, returnUrl: 'http://x.test/' })).rejects.toThrow(
      /no longer used/,
    );
  });

  it('cannot be bypassed from the generic settings page', async () => {
    for (const key of ['active_payment_provider', 'disabled_payment_providers']) {
      const res = await asSuper('PATCH', `/admin/system-settings/${key}`, { value: 'beta' });
      expect(res.status).toBe(400);
    }
    expect((await entry('alpha')).active).toBe(true);
  });
});

describe('provider names and simultaneous changes', () => {
  it('rejects a name that is malformed or not known, and saves nothing', async () => {
    for (const name of ['alpha,beta', 'nope']) {
      const res = await asSuper('PUT', `/admin/payment-providers/${encodeURIComponent(name)}/enabled`, {
        enabled: false,
        reason: 'x',
      });
      expect(res.status).toBe(400);
    }
    const row = await db.query.systemSettings.findFirst({
      where: eq(systemSettings.key, 'disabled_payment_providers'),
    });
    expect(row?.value).toBe('');
  });

  it('never ends with the active provider switched off, whichever change lands first', async () => {
    await Promise.all([
      asSuper('PUT', '/admin/payment-providers/active', { provider: 'beta', reason: 'move' }),
      asSuper('PUT', '/admin/payment-providers/beta/enabled', { enabled: false, reason: 'close' }),
    ]);
    const beta = await entry('beta');
    expect(beta.active && !beta.enabled).toBe(false);
  });
});
