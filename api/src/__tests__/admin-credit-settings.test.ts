import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  adminAuditLog,
  creditPacks,
  creditRates,
  creditTypes,
  orgCreditOverrides,
  systemSettings,
} from '../db/index.js';
import { allowanceForOrg, getPricing, getRate } from '../services/pricing.js';
import { listWallets } from '../services/credits.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const SUPER = 'credit-settings-super';
const SUPPORT = 'credit-settings-support';
const ACTOR = 'ops@credit-settings.test';
const db = getDb();

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Admin-Email': ACTOR },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown) => call(method, path, SUPER, body);
const asSupport = (method: string, path: string, body?: unknown) => call(method, path, SUPPORT, body);

const SETTING_KEYS = [
  'seat_price_cents',
  'annual_discount_months',
  'payment_grace_days',
  'credit_alert_levels',
  'credits_enforced',
];
let savedSettings: { key: string; value: string }[] = [];
let savedSmsAllowance = 0;
let org: TestOrg;

const auditFor = async (action: string, targetId: string) => {
  const rows = await db.select().from(adminAuditLog).where(eq(adminAuditLog.targetId, targetId));
  return rows.filter((r) => r.action === action);
};

beforeAll(async () => {
  vi.stubEnv('SUPER_ADMIN_API_KEY', SUPER);
  vi.stubEnv('ADMIN_API_KEY', SUPPORT);
  org = await signUpTestOrg('credit-settings');
  savedSettings = (await db.select().from(systemSettings)).filter((s) => SETTING_KEYS.includes(s.key));
  const sms = await db.query.creditTypes.findFirst({ where: eq(creditTypes.creditType, 'sms') });
  savedSmsAllowance = sms?.allowancePerSeatMonthly ?? 0;
});

afterAll(async () => {
  for (const s of savedSettings) {
    await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  }
  await db
    .update(creditTypes)
    .set({ allowancePerSeatMonthly: savedSmsAllowance })
    .where(eq(creditTypes.creditType, 'sms'));
  await db.delete(creditRates).where(eq(creditRates.country, 'ZZ'));
  await db.delete(creditPacks).where(like(creditPacks.name, 'test-pack-%'));
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
  await removeTestOrg(org);
  vi.unstubAllEnvs();
});

describe('who may change credit settings', () => {
  const changes: [string, string, unknown][] = [
    ['PUT', '/admin/credit-settings/billing', { seatPriceCents: 900, reason: 'x' }],
    ['PUT', '/admin/credit-settings/types/sms', { allowancePerSeat: 10, reason: 'x' }],
    [
      'PUT',
      '/admin/credit-settings/rates',
      { creditType: 'sms', country: 'ZZ', category: 'default', creditsPerSend: 1, reason: 'x' },
    ],
    [
      'POST',
      '/admin/credit-settings/packs',
      { creditType: 'sms', credits: 100, priceCents: 500, name: 'test-pack-x', reason: 'x' },
    ],
  ];

  it.each(changes)('support staff cannot %s %s', async (method, path, body) => {
    const res = await asSupport(method, path, body);
    expect(res.status).toBe(403);
  });

  it('support staff cannot set an org override or send a gift', async () => {
    const o = await asSupport('PUT', `/admin/orgs/${org.orgId}/credit-overrides/sms`, {
      allowancePerSeat: 5,
      expiresAt: '2099-01-01T00:00:00Z',
      reason: 'x',
    });
    const g = await asSupport('POST', `/admin/orgs/${org.orgId}/credit-gifts`, {
      creditType: 'sms',
      amount: 5,
      reason: 'x',
    });
    expect([o.status, g.status]).toEqual([403, 403]);
  });

  it('support staff can read the settings', async () => {
    const res = await asSupport('GET', '/admin/credit-settings');
    expect(res.status).toBe(200);
  });
});

describe('values are checked', () => {
  const bad: [string, unknown][] = [
    ['/admin/credit-settings/billing', { seatPriceCents: 0, reason: 'x' }],
    ['/admin/credit-settings/billing', { seatPriceCents: 9.5, reason: 'x' }],
    ['/admin/credit-settings/billing', { paymentGraceDays: -1, reason: 'x' }],
    ['/admin/credit-settings/billing', { annualDiscountMonths: 12, reason: 'x' }],
    ['/admin/credit-settings/billing', { alertLevels: [0, 150], reason: 'x' }],
    ['/admin/credit-settings/billing', { seatPriceCents: 900 }],
    ['/admin/credit-settings/types/sms', { allowancePerSeat: -1, reason: 'x' }],
    ['/admin/credit-settings/types/fax', { allowancePerSeat: 1, reason: 'x' }],
    [
      '/admin/credit-settings/rates',
      { creditType: 'sms', country: 'ZZ', category: 'default', creditsPerSend: 0, reason: 'x' },
    ],
  ];

  it.each(bad)('refuses %s with %j', async (path, body) => {
    const res = await asSuper('PUT', path, body);
    expect(res.status).toBe(400);
  });

  it('refuses a pack with no credits', async () => {
    const res = await asSuper('POST', '/admin/credit-settings/packs', {
      creditType: 'sms',
      credits: 0,
      priceCents: 500,
      name: 'test-pack-bad',
      reason: 'x',
    });
    expect(res.status).toBe(400);
  });

  it('refuses a gift that is not a whole number above zero', async () => {
    const res = await asSuper('POST', `/admin/orgs/${org.orgId}/credit-gifts`, {
      creditType: 'sms',
      amount: 0,
      reason: 'x',
    });
    expect(res.status).toBe(400);
  });

  it('switches credits on and off, and audits the change', async () => {
    const on = await asSuper('PUT', '/admin/credit-settings/billing', {
      creditsEnforced: true,
      reason: 'launch check',
    });
    expect(on.status).toBe(200);
    expect((await getPricing(db)).creditsEnforced).toBe(true);
    const rows = await auditFor('credit_settings.billing.update', 'billing');
    expect(rows.some((r) => (r.afterState as { creditsEnforced?: boolean }).creditsEnforced === true)).toBe(true);
    await asSuper('PUT', '/admin/credit-settings/billing', { creditsEnforced: false, reason: 'launch check over' });
    expect((await getPricing(db)).creditsEnforced).toBe(false);
  });

  it('leaves the stored value alone when a change is refused', async () => {
    const before = await getPricing(db);
    await asSuper('PUT', '/admin/credit-settings/billing', { seatPriceCents: -5, reason: 'x' });
    expect(await getPricing(db)).toEqual(before);
  });
});

describe('billing settings', () => {
  it('changes are read back, and each writes an audit entry with the actor, old value, new value and reason', async () => {
    await asSuper('PUT', '/admin/credit-settings/billing', { seatPriceCents: 1100, reason: 'first price' });
    const res = await asSuper('PUT', '/admin/credit-settings/billing', {
      seatPriceCents: 1300,
      annualDiscountMonths: 2,
      paymentGraceDays: 10,
      alertLevels: [70, 90, 100],
      reason: 'launch values',
    });
    expect(res.status).toBe(200);
    const pricing = await getPricing(db);
    expect(pricing).toMatchObject({
      seatPriceCents: 1300,
      annualDiscountMonths: 2,
      paymentGraceDays: 10,
      alertLevels: [70, 90, 100],
    });

    const entries = await auditFor('credit_settings.billing.update', 'billing');
    const last = entries.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]!;
    expect(last.actorEmail).toBe(ACTOR);
    expect(last.actorRole).toBe('superadmin');
    expect(last.reason).toBe('launch values');
    expect(last.beforeState).toMatchObject({ seatPriceCents: 1100 });
    expect(last.afterState).toMatchObject({ seatPriceCents: 1300, paymentGraceDays: 10 });
  });

  it('sets the days on which a failed payment is tried again, audited, and refuses a bad list', async () => {
    const before = (await getPricing(db)).paymentRetryDays;
    const res = await asSuper('PUT', '/admin/credit-settings/billing', { paymentRetryDays: [2, 5], reason: 'retries' });
    expect(res.status).toBe(200);
    expect((await getPricing(db)).paymentRetryDays).toEqual([2, 5]);
    const bad = await asSuper('PUT', '/admin/credit-settings/billing', { paymentRetryDays: [0], reason: 'bad' });
    expect(bad.status).toBe(400);
    const unordered = await asSuper('PUT', '/admin/credit-settings/billing', { paymentRetryDays: [7, 3], reason: 'x' });
    expect(unordered.status).toBe(400);
    const repeated = await asSuper('PUT', '/admin/credit-settings/billing', { paymentRetryDays: [3, 3], reason: 'x' });
    expect(repeated.status).toBe(400);
    await asSuper('PUT', '/admin/credit-settings/billing', { paymentRetryDays: before, reason: 'restore' });
    expect((await getPricing(db)).paymentRetryDays).toEqual(before);
  });

  it('a change that sets the same value writes no audit entry', async () => {
    const before = (await auditFor('credit_settings.billing.update', 'billing')).length;
    await asSuper('PUT', '/admin/credit-settings/billing', { seatPriceCents: 1300, reason: 'no change' });
    expect((await auditFor('credit_settings.billing.update', 'billing')).length).toBe(before);
  });
});

describe('allowances and rates', () => {
  it('sets the allowance per seat for a credit type and audits it', async () => {
    const res = await asSuper('PUT', '/admin/credit-settings/types/sms', { allowancePerSeat: 25, reason: 'launch' });
    expect(res.status).toBe(200);
    expect((await getPricing(db)).allowances['sms']).toBe(25);
    const [entry] = await auditFor('credit_settings.type.update', 'sms');
    expect(entry?.afterState).toMatchObject({ allowancePerSeat: 25 });
    expect(entry?.beforeState).toMatchObject({ allowancePerSeat: savedSmsAllowance });
  });

  it('a rate for a country and category beats the default, which beats nothing', async () => {
    await asSuper('PUT', '/admin/credit-settings/rates', {
      creditType: 'sms',
      country: 'XX',
      category: 'default',
      creditsPerSend: 1,
      reason: 'default',
    });
    await asSuper('PUT', '/admin/credit-settings/rates', {
      creditType: 'sms',
      country: 'ZZ',
      category: 'default',
      creditsPerSend: 4,
      reason: 'test',
    });
    expect(await getRate(db, { creditType: 'sms', country: 'ZZ', category: 'default' })).toBe(4);
    expect(await getRate(db, { creditType: 'sms', country: 'FI', category: 'default' })).toBe(1);
    expect(await getRate(db, { creditType: 'viber', country: 'ZZ', category: 'nothing-set' })).toBeNull();
  });

  it('copies the old WhatsApp and Viber country rates', async () => {
    expect(await getRate(db, { creditType: 'whatsapp', country: 'AR', category: 'marketing' })).toBe(5);
    expect(await getRate(db, { creditType: 'viber', country: 'XX', category: 'promotional' })).not.toBeNull();
  });
});

describe('packs', () => {
  it('creates, changes and hides a pack, with an audit entry each time', async () => {
    const created = await asSuper('POST', '/admin/credit-settings/packs', {
      creditType: 'sms',
      credits: 500,
      priceCents: 2500,
      name: 'test-pack-a',
      reason: 'new pack',
    });
    expect(created.status).toBe(201);
    const { pack } = (await created.json()) as { pack: { id: string } };

    const changed = await asSuper('PUT', `/admin/credit-settings/packs/${pack.id}`, {
      creditType: 'sms',
      credits: 500,
      priceCents: 2000,
      name: 'test-pack-a',
      active: false,
      reason: 'cheaper, hidden',
    });
    expect(changed.status).toBe(200);

    expect((await getPricing(db)).packs.find((p) => p.id === pack.id)).toBeUndefined();
    const entries = await auditFor('credit_settings.pack.update', pack.id);
    expect(entries[0]?.beforeState).toMatchObject({ priceCents: 2500, active: true });
    expect(entries[0]?.afterState).toMatchObject({ priceCents: 2000, active: false });
    expect(await auditFor('credit_settings.pack.create', pack.id)).toHaveLength(1);
  });

  it('answers 404 for a pack that does not exist', async () => {
    const res = await asSuper('PUT', '/admin/credit-settings/packs/00000000-0000-0000-0000-000000000000', {
      creditType: 'sms',
      credits: 5,
      priceCents: 5,
      name: 'test-pack-none',
      active: true,
      reason: 'x',
    });
    expect(res.status).toBe(404);
  });
});

describe('per-org overrides', () => {
  it('replace the allowance until they end, then the global value applies again', async () => {
    const global = (await getPricing(db)).allowances['sms'];
    const res = await asSuper('PUT', `/admin/orgs/${org.orgId}/credit-overrides/sms`, {
      allowancePerSeat: 99,
      expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
      reason: 'design partner',
    });
    expect(res.status).toBe(200);
    expect(
      await allowanceForOrg(db, { orgId: org.orgId, creditType: 'sms', now: new Date(Date.now() + 86_400_000) }),
    ).toBe(99);
    expect(
      await allowanceForOrg(db, { orgId: org.orgId, creditType: 'sms', now: new Date(Date.now() + 86_400_000 * 60) }),
    ).toBe(global);
    const [entry] = await auditFor('credit_settings.override.set', org.orgId);
    expect(entry?.reason).toBe('design partner');
    expect(entry?.actorEmail).toBe(ACTOR);
  });

  it('do not reach another org', async () => {
    const other = await signUpTestOrg('credit-settings-other');
    try {
      const global = (await getPricing(db)).allowances['sms'];
      expect(await allowanceForOrg(db, { orgId: other.orgId, creditType: 'sms', now: new Date('2030-01-01') })).toBe(
        global,
      );
    } finally {
      await removeTestOrg(other);
    }
  });

  it('are removed with the org', async () => {
    await removeTestOrg(
      await signUpTestOrg('credit-settings-gone').then(async (o) => {
        const res = await asSuper('PUT', `/admin/orgs/${o.orgId}/credit-overrides/sms`, {
          allowancePerSeat: 1,
          expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
          reason: 'cascade-check',
        });
        expect(res.status).toBe(200);
        return o;
      }),
    );
    const left = await db.select().from(orgCreditOverrides).where(eq(orgCreditOverrides.reason, 'cascade-check'));
    expect(left).toHaveLength(0);
  });
});

describe('gifts', () => {
  it('add top-up credits to the org reserve and are audited', async () => {
    const res = await asSuper('POST', `/admin/orgs/${org.orgId}/credit-gifts`, {
      creditType: 'sms',
      amount: 40,
      reason: 'apology',
    });
    expect(res.status).toBe(201);
    const wallets = await listWallets(db, org.orgId, null);
    expect(wallets.find((w) => w.type === 'sms')).toMatchObject({ allowance: 0, topup: 40 });
    const [entry] = await auditFor('credit_settings.gift', org.orgId);
    expect(entry?.afterState).toMatchObject({ creditType: 'sms', amount: 40 });
    expect(entry?.reason).toBe('apology');
  });
});

describe('existing staff audit entries', () => {
  it('a plan config change records who made it', async () => {
    const current = await db.query.planConfigs.findFirst();
    const res = await asSuper('PATCH', `/admin/plan-configs/${current!.plan}`, {
      emailMonthlyCap: current!.emailMonthlyCap,
    });
    expect(res.status).toBe(200);
    const [entry] = await auditFor('plan_config.update', current!.plan);
    expect(entry?.actorEmail).toBe(ACTOR);
  });

  it('a system setting change records the old value', async () => {
    const row = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'freq_cap_window_days') });
    const res = await asSuper('PATCH', '/admin/system-settings/freq_cap_window_days', { value: row!.value });
    expect(res.status).toBe(200);
    const [entry] = await auditFor('system_setting.update', 'freq_cap_window_days');
    expect(entry?.beforeState).toMatchObject({ value: row!.value });
  });
});

describe('review fixes', () => {
  it('a pack or workspace id that is not a UUID is a plain not-found, not a server error', async () => {
    const pack = await asSuper('PUT', '/admin/credit-settings/packs/abc', {
      creditType: 'sms',
      credits: 5,
      priceCents: 5,
      name: 'test-pack-none',
      active: true,
      reason: 'x',
    });
    const override = await asSuper('PUT', '/admin/orgs/abc/credit-overrides/sms', {
      allowancePerSeat: 1,
      expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
      reason: 'x',
    });
    const gift = await asSuper('POST', '/admin/orgs/abc/credit-gifts', { creditType: 'sms', amount: 1, reason: 'x' });
    expect([pack.status, override.status, gift.status]).toEqual([404, 404, 404]);
  });

  it('refuses an override that ends far away or is huge', async () => {
    const far = await asSuper('PUT', `/admin/orgs/${org.orgId}/credit-overrides/sms`, {
      allowancePerSeat: 5,
      expiresAt: '2206-01-01T00:00:00Z',
      reason: 'x',
    });
    const huge = await asSuper('PUT', `/admin/orgs/${org.orgId}/credit-overrides/sms`, {
      allowancePerSeat: 5_000_000,
      expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
      reason: 'x',
    });
    expect([far.status, huge.status]).toEqual([400, 400]);
  });

  it('replacing an override records the old one in the audit entry', async () => {
    const soon = new Date(Date.now() + 86_400_000 * 30).toISOString();
    await asSuper('PUT', `/admin/orgs/${org.orgId}/credit-overrides/email`, {
      allowancePerSeat: 7,
      expiresAt: soon,
      reason: 'first',
    });
    await asSuper('PUT', `/admin/orgs/${org.orgId}/credit-overrides/email`, {
      allowancePerSeat: 3,
      expiresAt: soon,
      reason: 'second',
    });
    const entries = (await auditFor('credit_settings.override.set', org.orgId)).filter((e) => e.reason === 'second');
    expect(entries[0]?.beforeState).toMatchObject({ creditType: 'email', allowancePerSeat: 7 });
  });
});
