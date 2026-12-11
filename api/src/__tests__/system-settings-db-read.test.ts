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
import { systemSettings, baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';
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
  const body = (await signUpRes.json()) as { user: { id: string } };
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
    { key: 'trial_duration_days', expectedValue: '14' },
    { key: 'rate_limit_global_rpm', expectedValue: '120' },
    { key: 'rate_limit_auth_rpm', expectedValue: '10' },
    { key: 'email_overage_rate_per_thousand_cents', expectedValue: '250' },
    { key: 'max_announcement_attempts', expectedValue: '5' },
    { key: 'circuit_breaker_failure_threshold', expectedValue: '3' },
    { key: 'circuit_breaker_window_hours', expectedValue: '24' },
    { key: 'line_free_monthly_quota', expectedValue: '500' },
    { key: 'line_credit_rate', expectedValue: '2' },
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
    await db.update(systemSettings).set({ value: '2' }).where(eq(systemSettings.key, 'line_credit_rate'));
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
