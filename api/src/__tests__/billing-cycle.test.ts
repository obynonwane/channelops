/** The daily billing run: renewals, retries after a failed payment, mandatory emails, read-only. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  billingCustomers,
  invoices,
  notificationPreferences,
  orgs,
  subscriptions,
  systemSettings,
  users,
} from '../db/index.js';
import { runBillingCycle } from '../services/billing-cycle.js';
import { clearProviders, registerProvider } from '../services/payments/registry.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const sent = vi.hoisted(() => [] as { to: string; subject: string; text?: string }[]);
vi.mock('../services/mailer.js', () => ({
  sendEmail: vi.fn(async (payload: { to: string; subject: string; text?: string }) => {
    sent.push(payload);
    return 'id';
  }),
}));

const db = getDb();
const DAY = 24 * 3600 * 1000;
const KEYS = ['seat_price_cents', 'payment_grace_days', 'payment_retry_days', 'active_payment_provider'];
let saved: Array<typeof systemSettings.$inferSelect> = [];
let org: TestOrg;
let admin: TestMember;
let adminEmail = '';
let provider: FakePaymentProvider;
const periodEnd = new Date(Date.now() - 2 * 3600 * 1000);
const at = (days: number) => new Date(periodEnd.getTime() + days * DAY + 1000);

async function setting(key: string, value: string) {
  await db
    .insert(systemSettings)
    .values({ key, value, description: key })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });
}

const orgRow = async () => (await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) }))!;
const subRow = async () => (await db.query.subscriptions.findFirst({ where: eq(subscriptions.orgId, org.orgId) }))!;

beforeAll(async () => {
  saved = (await db.select().from(systemSettings)).filter((s) => KEYS.includes(s.key));
  org = await signUpTestOrg('cycle-a');
  admin = await addTestMember(org, 'cycle-admin', 'space_operator');
  await db.update(users).set({ orgRole: 'org_admin' }).where(eq(users.id, admin.userId));
  adminEmail = (await db.query.users.findFirst({ where: eq(users.id, admin.userId) }))?.email ?? '';
});

afterAll(async () => {
  await admin.remove();
  await removeTestOrg(org);
  for (const s of saved) await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  await db.delete(systemSettings).where(eq(systemSettings.key, 'payment_retry_days'));
  clearProviders();
});

beforeEach(async () => {
  sent.length = 0;
  provider = new FakePaymentProvider();
  clearProviders();
  registerProvider(provider);
  await setting('seat_price_cents', '1000');
  await setting('payment_grace_days', '14');
  await setting('payment_retry_days', '1,3,7,14');
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
  await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
  await db.delete(notificationPreferences).where(eq(notificationPreferences.orgId, org.orgId));
  await db
    .update(orgs)
    .set({ paymentFailedAt: null, paymentFailureCount: 0, readOnlyAt: null })
    .where(eq(orgs.id, org.orgId));
  await db
    .insert(billingCustomers)
    .values({ orgId: org.orgId, provider: 'fake', customerRef: 'cus_1', methodRef: 'mth_1' });
  await db.insert(subscriptions).values({
    orgId: org.orgId,
    provider: 'fake',
    interval: 'month',
    seats: 2,
    anchorDay: 1,
    unitPriceCents: 1000,
    periodStart: new Date(periodEnd.getTime() - 30 * DAY),
    periodEnd,
  });
});

async function failAt(days: number) {
  provider.nextChargeFails = 'Card declined';
  await runBillingCycle(db, at(days));
}

describe('a renewal that is due', () => {
  it('charges the seats there are, moves the period on and leaves no failure behind', async () => {
    await runBillingCycle(db, at(0));
    expect(provider.charges).toHaveLength(1);
    expect(provider.charges[0]!.amountCents).toBe(2000);
    expect((await subRow()).periodEnd.getTime()).toBeGreaterThan(periodEnd.getTime());
    expect((await orgRow()).paymentFailedAt).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('waits until the period has ended', async () => {
    await runBillingCycle(db, new Date(periodEnd.getTime() - 3600_000));
    expect(provider.charges).toHaveLength(0);
  });

  it('does not count a payment that is still being processed as a failure', async () => {
    provider.nextChargePending = true;
    await runBillingCycle(db, at(0));
    expect((await orgRow()).paymentFailedAt).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('leaves a cancelled subscription alone', async () => {
    await db.update(subscriptions).set({ status: 'canceled' }).where(eq(subscriptions.orgId, org.orgId));
    await runBillingCycle(db, at(0));
    expect(provider.charges).toHaveLength(0);
  });
});

describe('a declined renewal', () => {
  it('records the failure and emails the Org Owner and every Org Admin, whatever their preferences', async () => {
    await db
      .insert(notificationPreferences)
      .values({ orgId: org.orgId, userId: admin.userId, emailOn: ['announcement_sent'] });
    await failAt(0);
    const row = await orgRow();
    expect(row.paymentFailureCount).toBe(1);
    expect(row.paymentFailedAt).not.toBeNull();
    expect(sent).toHaveLength(2);
    expect(sent.every((m) => /payment/i.test(m.subject))).toBe(true);
    expect(sent.map((m) => m.to)).toContain(adminEmail);
    expect((await subRow()).status).toBe('active');
  });

  it('retries on the configured days and not between them, with one email for each failure', async () => {
    await failAt(0);
    await runBillingCycle(db, at(0.5));
    expect(provider.charges).toHaveLength(1);
    await failAt(1);
    expect(provider.charges).toHaveLength(2);
    await runBillingCycle(db, at(2));
    expect(provider.charges).toHaveLength(2);
    await failAt(3);
    expect(provider.charges).toHaveLength(3);
    expect((await orgRow()).paymentFailureCount).toBe(3);
    expect(sent).toHaveLength(6);
  });

  it('uses the retry days staff set', async () => {
    await setting('payment_retry_days', '2');
    await failAt(0);
    await runBillingCycle(db, at(1));
    expect(provider.charges).toHaveLength(1);
    await failAt(2);
    expect(provider.charges).toHaveLength(2);
    await runBillingCycle(db, at(5));
    expect(provider.charges).toHaveLength(2);
  });

  it('clears the failure and any read-only mark when a retry is paid', async () => {
    await failAt(0);
    await runBillingCycle(db, at(1));
    const row = await orgRow();
    expect(row.paymentFailedAt).toBeNull();
    expect(row.paymentFailureCount).toBe(0);
    expect(row.readOnlyAt).toBeNull();
    expect((await subRow()).periodEnd.getTime()).toBeGreaterThan(periodEnd.getTime());
  });
});

describe('when the grace period ends unpaid', () => {
  it('makes the organisation read-only, tells the owner and admins, and stops retrying', async () => {
    await failAt(0);
    await failAt(1);
    await failAt(3);
    await failAt(7);
    expect((await orgRow()).readOnlyAt).toBeNull();
    sent.length = 0;
    await failAt(14);
    const row = await orgRow();
    expect(row.readOnlyAt).not.toBeNull();
    expect(sent.some((m) => /paused/i.test(m.subject))).toBe(true);
    const charges = provider.charges.length;
    await runBillingCycle(db, at(20));
    expect(provider.charges).toHaveLength(charges);
    expect((await orgRow()).readOnlyAt).not.toBeNull();
  });

  it('uses the grace days staff set', async () => {
    await setting('payment_grace_days', '3');
    await failAt(0);
    await failAt(1);
    expect((await orgRow()).readOnlyAt).toBeNull();
    await failAt(3);
    expect((await orgRow()).readOnlyAt).not.toBeNull();
  });
});

describe('POST /internal/billing/run', () => {
  const run = (token?: string) =>
    app.fetch(
      new Request('http://localhost/internal/billing/run', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }),
    );

  it('is switched off until a job token is set', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', '');
    expect((await run('anything')).status).toBe(404);
  });

  it('refuses a missing or wrong token, and runs for the right one', async () => {
    vi.stubEnv('INTERNAL_JOB_TOKEN', 'job-secret-for-tests');
    expect((await run()).status).toBe(401);
    expect((await run('nope')).status).toBe(401);
    const ok = await run('job-secret-for-tests');
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ renewed: expect.any(Number), failed: expect.any(Number) });
    vi.unstubAllEnvs();
  });
});
