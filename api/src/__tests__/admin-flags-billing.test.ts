/**
 * Admin panel: feature flags, per-organisation overrides, override history and billing actions.
 * Requires a live DATABASE_URL. Test flags are named `admin-test-flag-*`; test organisations use the slug prefix `admin-flags-test-`.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { orgs, featureFlags, orgFeatureOverrides, orgOverrideHistory, adminAuditLog } from '../db/index.js';
import { eq, inArray, like } from 'drizzle-orm';
import { randomUUID } from 'crypto';

const SUPER = 'flags-test-super';
const SUPPORT = 'flags-test-support';
const suffix = Date.now();
const FLAG = `admin-test-flag-${suffix}`;
let orgId = '';
let stripeOrgId = '';

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'X-Admin-Email': 'ops@admin-flags.test',
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown) => call(method, path, SUPER, body);
const asSupport = (method: string, path: string, body?: unknown) => call(method, path, SUPPORT, body);

beforeAll(async () => {
  vi.stubEnv('SUPER_ADMIN_API_KEY', SUPER);
  vi.stubEnv('ADMIN_API_KEY', SUPPORT);
  vi.stubEnv('STRIPE_SECRET_KEY', '');
  const db = getDb();
  await db.insert(featureFlags).values([
    { flag: FLAG, tier: 'starter', enabled: false },
    { flag: FLAG, tier: 'pro', enabled: true },
  ]);
  const [org] = await db
    .insert(orgs)
    .values({ name: `Flags ${suffix}`, slug: `admin-flags-test-a-${suffix}` })
    .returning({ id: orgs.id });
  orgId = org!.id;
  const [withStripe] = await db
    .insert(orgs)
    .values({ name: `Stripe ${suffix}`, slug: `admin-flags-test-b-${suffix}`, stripeCustomerId: `cus_test_${suffix}` })
    .returning({ id: orgs.id });
  stripeOrgId = withStripe!.id;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  await db.delete(adminAuditLog).where(like(adminAuditLog.actorEmail, '%@admin-flags.test'));
  await db.delete(orgOverrideHistory).where(inArray(orgOverrideHistory.orgId, [orgId, stripeOrgId]));
  await db.delete(orgFeatureOverrides).where(inArray(orgFeatureOverrides.orgId, [orgId, stripeOrgId]));
  await db.delete(featureFlags).where(eq(featureFlags.flag, FLAG));
  await db.delete(orgs).where(inArray(orgs.id, [orgId, stripeOrgId]));
});

describe('global feature flags', () => {
  it('lists flags by tier', async () => {
    const body = (await (await asSupport('GET', '/admin/feature-flags')).json()) as {
      flags: Record<string, Record<string, boolean>>;
      tiers: string[];
      flagNames: string[];
    };
    expect(body.flags[FLAG]).toEqual({ pro: true, starter: false });
    expect(body.flagNames).toContain(FLAG);
    expect(body.tiers).toEqual(expect.arrayContaining(['starter', 'pro']));
  });

  it('lets only a super admin change a flag, and records who and why', async () => {
    expect(
      (await asSupport('PUT', '/admin/feature-flags', { flag: FLAG, tier: 'starter', enabled: true })).status,
    ).toBe(403);
    expect((await asSuper('PUT', '/admin/feature-flags', { flag: FLAG, tier: 'nope', enabled: true })).status).toBe(
      404,
    );
    const put = await asSuper('PUT', '/admin/feature-flags', {
      flag: FLAG,
      tier: 'starter',
      enabled: true,
      reason: 'launch',
    });
    expect(((await put.json()) as { flag: { enabled: boolean; updatedBy: string } }).flag).toMatchObject({
      enabled: true,
      updatedBy: 'ops@admin-flags.test',
    });
    const audit = (await (await asSupport('GET', `/admin/audit-log?targetId=${FLAG}:starter`)).json()) as {
      entries: {
        action: string;
        beforeState: { enabled: boolean };
        afterState: { enabled: boolean };
        reason: string;
      }[];
    };
    expect(audit.entries[0]).toMatchObject({
      action: 'feature_flag.update',
      beforeState: { enabled: false },
      afterState: { enabled: true },
      reason: 'launch',
    });
  });

  it('changes a flag through the tier path and requires a reason', async () => {
    expect((await asSupport('PATCH', `/admin/feature-flags/${FLAG}/pro`, { enabled: false, reason: 'x' })).status).toBe(
      403,
    );
    expect((await asSuper('PATCH', `/admin/feature-flags/${FLAG}/pro`, { enabled: false })).status).toBe(400);
    expect((await asSuper('PATCH', `/admin/feature-flags/${FLAG}/nope`, { enabled: false, reason: 'x' })).status).toBe(
      404,
    );
    const res = await asSuper('PATCH', `/admin/feature-flags/${FLAG}/pro`, { enabled: false, reason: 'incident' });
    expect(((await res.json()) as { flag: { enabled: boolean } }).flag.enabled).toBe(false);
  });
});

describe('per-organisation overrides', () => {
  it('creates an override with POST, replaces it with POST or PUT, and shows the effective value', async () => {
    expect(
      (await asSupport('POST', `/admin/orgs/${orgId}/feature-flags`, { flag: FLAG, enabled: true, reason: 'x' }))
        .status,
    ).toBe(403);
    const created = await asSuper('POST', `/admin/orgs/${orgId}/feature-flags`, {
      flag: FLAG,
      enabled: true,
      reason: 'pilot',
    });
    const first = ((await created.json()) as { override: { id: string; enabled: boolean; actorEmail: string } })
      .override;
    expect(first).toMatchObject({ enabled: true, actorEmail: 'ops@admin-flags.test' });
    const again = await asSuper('POST', `/admin/orgs/${orgId}/feature-flags`, {
      flag: FLAG,
      enabled: false,
      reason: 'pilot over',
    });
    const second = ((await again.json()) as { override: { id: string; enabled: boolean } }).override;
    expect(second).toMatchObject({ id: first.id, enabled: false });

    expect(
      (await asSuper('PUT', `/admin/orgs/${orgId}/feature-flags/${FLAG}`, { enabled: true, reason: 'back on' })).status,
    ).toBe(200);
    const view = (await (await asSupport('GET', `/admin/orgs/${orgId}/feature-flags`)).json()) as {
      flags: { flag: string; tier: string; effectiveEnabled: boolean; override: { reason: string } | null }[];
      overrides: unknown[];
    };
    const mine = view.flags.filter((f) => f.flag === FLAG);
    expect(mine).toHaveLength(2);
    expect(mine.every((f) => f.effectiveEnabled && f.override?.reason === 'back on')).toBe(true);
    expect(view.overrides).toHaveLength(1);
  });

  it('removes an override and refuses non-super admins', async () => {
    expect((await asSupport('DELETE', `/admin/orgs/${orgId}/feature-flags/${FLAG}`)).status).toBe(403);
    expect(
      (await asSupport('PUT', `/admin/orgs/${orgId}/feature-flags/${FLAG}`, { enabled: true, reason: 'x' })).status,
    ).toBe(403);
    expect((await asSuper('DELETE', `/admin/orgs/${orgId}/feature-flags/${FLAG}`)).status).toBe(200);
    const left = await getDb().query.orgFeatureOverrides.findMany({ where: eq(orgFeatureOverrides.orgId, orgId) });
    expect(left).toEqual([]);
  });

  it('lists override history newest first', async () => {
    const db = getDb();
    await db.insert(orgOverrideHistory).values([
      {
        orgId,
        field: 'seats',
        oldValue: '3',
        newValue: '5',
        reason: 'older',
        actorEmail: 'ops@admin-flags.test',
        createdAt: new Date(Date.now() - 5000),
      },
      { orgId, field: 'seats', oldValue: '5', newValue: '9', reason: 'newer', actorEmail: 'ops@admin-flags.test' },
    ]);
    const body = (await (await asSupport('GET', `/admin/orgs/${orgId}/overrides`)).json()) as {
      history: { reason: string }[];
    };
    expect(body.history.map((h) => h.reason)).toEqual(['newer', 'older']);
    expect(
      ((await (await asSupport('GET', `/admin/orgs/${randomUUID()}/overrides`)).json()) as { history: unknown[] })
        .history,
    ).toEqual([]);
  });
});

describe('billing actions', () => {
  it('adds credits for an organisation with a Stripe customer, and records the amount', async () => {
    expect(
      (await asSupport('POST', `/admin/orgs/${stripeOrgId}/billing/add-credits`, { amountCents: 500, reason: 'x' }))
        .status,
    ).toBe(403);
    expect(
      (await asSuper('POST', `/admin/orgs/${stripeOrgId}/billing/add-credits`, { amountCents: -1, reason: 'x' }))
        .status,
    ).toBe(400);
    expect(
      (await asSuper('POST', `/admin/orgs/${randomUUID()}/billing/add-credits`, { amountCents: 500, reason: 'x' }))
        .status,
    ).toBe(404);
    expect(
      (await asSuper('POST', `/admin/orgs/${orgId}/billing/add-credits`, { amountCents: 500, reason: 'x' })).status,
    ).toBe(422);
    const res = await asSuper('POST', `/admin/orgs/${stripeOrgId}/billing/add-credits`, {
      amountCents: 500,
      reason: 'goodwill',
    });
    expect(await res.json()).toEqual({ ok: true, amountCents: 500 });
    const audit = (await (
      await asSupport('GET', `/admin/audit-log?targetId=${stripeOrgId}&action=billing`)
    ).json()) as {
      entries: { action: string; afterState: { amountCents: number } }[];
    };
    expect(audit.entries[0]).toMatchObject({ action: 'billing.add_credits', afterState: { amountCents: 500 } });
  });

  it('records a waived overage and refuses unknown organisations and non-super admins', async () => {
    expect((await asSupport('POST', `/admin/orgs/${orgId}/billing/waive-overages`, { reason: 'x' })).status).toBe(403);
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/billing/waive-overages`, { reason: 'x' })).status).toBe(
      404,
    );
    expect((await asSuper('POST', `/admin/orgs/${orgId}/billing/waive-overages`, { reason: 'goodwill' })).status).toBe(
      200,
    );
  });
});
