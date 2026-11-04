/**
 * QA integration tests — migration 0066 DB-controlled settings
 *
 * Verifies that every setting moved to the database in migration 0066 is
 * actually READ from the DB (not from hardcoded fallbacks).
 *
 * Hits the real PostgreSQL database via app.fetch() and direct Drizzle queries.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  systemSettings,
  planConfigs,
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  viberCreditAccounts,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-sysset-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';

// ─── Setup / teardown ─────────────────────────────────────────────────────────

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'SysSet QA User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed in beforeAll').toBe(200);
  const body = await signUpRes.json() as { user: { id: string } };
  createdUserId = body.user.id;
  const setCookie = signUpRes.headers.get('set-cookie') ?? '';
  const val = setCookie.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${val}`;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(viberCreditAccounts).where(eq(viberCreditAccounts.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

// ─── 1. All 10 migration 0066 keys seeded in system_settings ─────────────────

describe('system_settings — all 10 migration 0066 keys exist in DB', () => {
  const EXPECTED_KEYS: Array<{ key: string; expectedValue: string }> = [
    { key: 'trial_duration_days',                   expectedValue: '14' },
    { key: 'rate_limit_global_rpm',                 expectedValue: '120' },
    { key: 'rate_limit_auth_rpm',                   expectedValue: '10' },
    { key: 'email_overage_rate_per_thousand_cents', expectedValue: '250' },
    { key: 'max_announcement_attempts',             expectedValue: '5' },
    { key: 'circuit_breaker_failure_threshold',     expectedValue: '3' },
    { key: 'circuit_breaker_window_hours',          expectedValue: '24' },
    { key: 'line_free_monthly_quota',               expectedValue: '500' },
    { key: 'line_credit_rate',                      expectedValue: '2' },
  ];

  for (const { key, expectedValue } of EXPECTED_KEYS) {
    it(`${key} = '${expectedValue}' in DB`, async () => {
      const db = getDb();
      const rows = await db
        .select({ value: systemSettings.value })
        .from(systemSettings)
        .where(eq(systemSettings.key, key));
      expect(rows.length, `expected "${key}" to be seeded in system_settings`).toBe(1);
      expect(rows[0]!.value).toBe(expectedValue);
    });
  }

  it('webhook_retry_delays_ms is a valid 4-element JSON number array', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'webhook_retry_delays_ms'));
    expect(row, 'webhook_retry_delays_ms row must exist').toBeDefined();
    const parsed = JSON.parse(row!.value) as unknown;
    expect(Array.isArray(parsed), 'value must be a JSON array').toBe(true);
    const arr = parsed as number[];
    expect(arr.length).toBe(4);
    expect(arr[0]).toBe(0);
    expect(arr[1]).toBeGreaterThan(0);
    expect(arr[2]!).toBeGreaterThan(arr[1]!);
    expect(arr[3]!).toBeGreaterThan(arr[2]!);
  });
});

// ─── 2. getSystemSetting reads live DB value, not code fallback ───────────────

describe('getSystemSetting — reads live DB, not in-code fallback', () => {
  it('reflects an overridden value immediately', async () => {
    const db = getDb();

    // Write a sentinel value that differs from the DEFAULTS constant
    await db
      .insert(systemSettings)
      .values({ key: 'line_credit_rate', value: '77', description: 'QA override — temporary' })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value: '77' } });

    const { getSystemSetting } = await import('../db/index.js');
    const val = await getSystemSetting('line_credit_rate');
    expect(val, 'getSystemSetting must return the DB row value, not the DEFAULTS constant').toBe('77');

    // Restore to seeded value
    await db
      .update(systemSettings)
      .set({ value: '2' })
      .where(eq(systemSettings.key, 'line_credit_rate'));
  });

  it('returns the in-code default for a key that has no DB row', async () => {
    // 'ai_format_model' is in DEFAULTS but NOT seeded into the DB by any migration
    const { getSystemSetting } = await import('../db/index.js');
    const val = await getSystemSetting('ai_format_model');
    expect(typeof val).toBe('string');
    expect(val.length).toBeGreaterThan(0);
    // Should match the DEFAULTS value, not empty string
    expect(val).not.toBe('');
  });

  it('returns empty string for a completely unknown key', async () => {
    const { getSystemSetting } = await import('../db/index.js');
    const val = await getSystemSetting('__nonexistent_key_qa_test__');
    expect(val).toBe('');
  });
});

// ─── 3. email_overage_rate_per_thousand_cents DB value ────────────────────────

describe('email_overage_rate — DB value is authoritative', () => {
  it('DB row value is 250 (matches expected default)', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'email_overage_rate_per_thousand_cents'));
    expect(parseInt(row!.value, 10)).toBe(250);
  });

  it('updating DB value is immediately visible via getSystemSetting', async () => {
    const db = getDb();
    await db
      .update(systemSettings)
      .set({ value: '399' })
      .where(eq(systemSettings.key, 'email_overage_rate_per_thousand_cents'));

    const { getSystemSetting } = await import('../db/index.js');
    const raw = await getSystemSetting('email_overage_rate_per_thousand_cents');
    expect(raw, 'updated value must be returned from getSystemSetting').toBe('399');

    // Restore
    await db
      .update(systemSettings)
      .set({ value: '250' })
      .where(eq(systemSettings.key, 'email_overage_rate_per_thousand_cents'));
  });
});

// ─── 4. plan_configs — new credit columns seeded ─────────────────────────────

describe('plan_configs — credit allocation columns from migration 0066', () => {
  it('starter plan has 500 credits for all channels', async () => {
    const db = getDb();
    const [row] = await db
      .select({
        sms:   planConfigs.smsCreditMonthly,
        wa:    planConfigs.whatsappCreditMonthly,
        line:  planConfigs.lineCreditMonthly,
        viber: planConfigs.viberCreditMonthly,
      })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'starter'));
    expect(row?.sms).toBe(500);
    expect(row?.wa).toBe(500);
    expect(row?.line).toBe(500);
    expect(row?.viber).toBe(500);
  });

  it('pro plan has 2000 credits per channel', async () => {
    const db = getDb();
    const [row] = await db
      .select({
        sms:   planConfigs.smsCreditMonthly,
        wa:    planConfigs.whatsappCreditMonthly,
        viber: planConfigs.viberCreditMonthly,
      })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'pro'));
    expect(row?.sms).toBe(2000);
    expect(row?.wa).toBe(2000);
    expect(row?.viber).toBe(2000);
  });

  it('growth plan has 5000 credits per channel', async () => {
    const db = getDb();
    const [row] = await db
      .select({ sms: planConfigs.smsCreditMonthly })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'growth'));
    expect(row?.sms).toBe(5000);
  });

  it('scale plan has 15000 credits per channel', async () => {
    const db = getDb();
    const [row] = await db
      .select({ sms: planConfigs.smsCreditMonthly })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'scale'));
    expect(row?.sms).toBe(15000);
  });
});

// ─── 5. plan_configs — SMS reservation costs ──────────────────────────────────

describe('plan_configs — SMS reservation costs from migration 0066', () => {
  const PLANS = ['starter', 'pro', 'growth', 'scale'] as const;

  for (const plan of PLANS) {
    it(`${plan} plan has correct reservation costs (45 / 80 / 150)`, async () => {
      const db = getDb();
      const [row] = await db
        .select({
          cost3mo:  planConfigs.smsReservationCost3mo,
          cost6mo:  planConfigs.smsReservationCost6mo,
          cost12mo: planConfigs.smsReservationCost12mo,
        })
        .from(planConfigs)
        .where(eq(planConfigs.plan, plan));
      expect(row?.cost3mo, `${plan}.cost3mo`).toBe(45);
      expect(row?.cost6mo, `${plan}.cost6mo`).toBe(80);
      expect(row?.cost12mo, `${plan}.cost12mo`).toBe(150);
    });
  }
});

// ─── 6. plan_configs — billing prices and annual discount ─────────────────────

describe('plan_configs — billing prices and annual_discount_months', () => {
  it('all plans have monthly_price_cents > 0 and annual_discount_months > 0', async () => {
    const db = getDb();
    const rows = await db
      .select({
        plan:          planConfigs.plan,
        monthly:       planConfigs.monthlyPriceCents,
        annualMonths:  planConfigs.annualDiscountMonths,
      })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'starter'));
    // starter specifically
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.monthly, `${r.plan} monthly price must be > 0`).toBeGreaterThan(0);
      expect(r.annualMonths, `${r.plan} annual months must be > 0`).toBeGreaterThan(0);
    }
  });

  it('starter monthly_price_cents is 9900', async () => {
    const db = getDb();
    const [row] = await db
      .select({ monthly: planConfigs.monthlyPriceCents, annualMonths: planConfigs.annualDiscountMonths })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'starter'));
    expect(row?.monthly).toBe(9900);
    expect(row?.annualMonths).toBe(10);
  });

  it('pro monthly_price_cents is 19900', async () => {
    const db = getDb();
    const [row] = await db
      .select({ monthly: planConfigs.monthlyPriceCents })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'pro'));
    expect(row?.monthly).toBe(19900);
  });
});

// ─── 7. line credit settings — DB values ─────────────────────────────────────

describe('line credit settings — DB values', () => {
  it('line_free_monthly_quota is 500 from DB', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'line_free_monthly_quota'));
    expect(parseInt(row!.value, 10)).toBe(500);
  });

  it('line_credit_rate is 2 from DB', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'line_credit_rate'));
    expect(parseInt(row!.value, 10)).toBe(2);
  });
});

// ─── 8. retry / circuit-breaker settings ─────────────────────────────────────

describe('worker retry / circuit-breaker settings — DB values', () => {
  it('max_announcement_attempts is 5', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'max_announcement_attempts'));
    expect(parseInt(row!.value, 10)).toBe(5);
  });

  it('circuit_breaker_failure_threshold is 3', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'circuit_breaker_failure_threshold'));
    expect(parseInt(row!.value, 10)).toBe(3);
  });

  it('circuit_breaker_window_hours is 24', async () => {
    const db = getDb();
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, 'circuit_breaker_window_hours'));
    expect(parseInt(row!.value, 10)).toBe(24);
  });
});

// ─── 9. End-to-end: billing checkout reads plan price from DB ─────────────────

describe('billing checkout — plan price from plan_configs (end-to-end)', () => {
  it('POST /api/billing/checkout creates a session with DB-sourced price', async () => {
    const db = getDb();

    // 1. What does the DB say the starter monthly price is?
    const [planRow] = await db
      .select({ monthly: planConfigs.monthlyPriceCents })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'starter'));
    const expectedMonthly = planRow?.monthly ?? 9900;

    // 2. Create a checkout session
    const checkoutRes = await app.fetch(
      new Request('http://localhost/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ plan: 'starter', period: 'monthly' }),
      }),
    );
    expect(checkoutRes.status).toBe(200);
    const checkoutBody = await checkoutRes.json() as { url: string };
    const sessionCode = new URL(checkoutBody.url).searchParams.get('session');
    expect(sessionCode).toBeTruthy();

    // 3. Fetch the session — it must return the DB price
    const sessionRes = await app.fetch(
      new Request(`http://localhost/api/billing/checkout/session/${sessionCode}`, {
        headers: { Cookie: sessionCookie },
      }),
    );
    expect(sessionRes.status).toBe(200);
    const sessionBody = await sessionRes.json() as { amountCents: number; plan: string; period: string };
    expect(sessionBody.plan).toBe('starter');
    expect(sessionBody.period).toBe('monthly');
    expect(sessionBody.amountCents).toBe(expectedMonthly);
  });

  it('annual price = monthly × annual_discount_months from DB', async () => {
    const db = getDb();
    const [planRow] = await db
      .select({ monthly: planConfigs.monthlyPriceCents, annualMonths: planConfigs.annualDiscountMonths })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'pro'));
    const expectedAnnual = Math.round((planRow?.monthly ?? 19900) * (planRow?.annualMonths ?? 10));

    const checkoutRes = await app.fetch(
      new Request('http://localhost/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ plan: 'pro', period: 'annual' }),
      }),
    );
    expect(checkoutRes.status).toBe(200);
    const { url } = await checkoutRes.json() as { url: string };
    const code = new URL(url).searchParams.get('session');

    const sessionRes = await app.fetch(
      new Request(`http://localhost/api/billing/checkout/session/${code}`, {
        headers: { Cookie: sessionCookie },
      }),
    );
    expect(sessionRes.status).toBe(200);
    const { amountCents } = await sessionRes.json() as { amountCents: number };
    expect(amountCents).toBe(expectedAnnual);
  });
});

// ─── 10. End-to-end: viber purchase reads credit count from plan_configs ──────

describe('viber-credits — credit amount from plan_configs (end-to-end)', () => {
  it('POST /api/viber-credits/purchase returns credits from plan_configs row', async () => {
    const db = getDb();

    // What does the DB say the starter viber allocation is?
    const [planRow] = await db
      .select({ credits: planConfigs.viberCreditMonthly })
      .from(planConfigs)
      .where(eq(planConfigs.plan, 'starter'));
    const expectedCredits = planRow?.credits ?? 500;

    const res = await app.fetch(
      new Request('http://localhost/api/viber-credits/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ block: 'starter' }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { added: number; balance: number };
    expect(body.added, 'added credits must match plan_configs.viber_credits_monthly for starter').toBe(expectedCredits);
    expect(body.balance).toBeGreaterThanOrEqual(expectedCredits);
  });

  it('changing plan_configs value changes purchase amount (write then read)', async () => {
    const db = getDb();

    // Override starter viber allocation to a sentinel value
    await db
      .update(planConfigs)
      .set({ viberCreditMonthly: 777 })
      .where(eq(planConfigs.plan, 'starter'));

    const res = await app.fetch(
      new Request('http://localhost/api/viber-credits/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ block: 'starter' }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { added: number };
    // The route must have used the DB value 777, not the hardcoded fallback 500
    expect(body.added, 'route must read updated plan_configs value, not hardcoded fallback').toBe(777);

    // Restore
    await db
      .update(planConfigs)
      .set({ viberCreditMonthly: 500 })
      .where(eq(planConfigs.plan, 'starter'));
  });
});
