import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminAuditLog, systemSettings } from '../db/index.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const ACTOR = 'ops@deliverability-settings.test';
const MISSING_ORG = '3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09';
let first: TestOrg;
let second: TestOrg;
let ORG = '';
let OTHER_ORG = '';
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

const KEYS = [
  'email_limit_start_per_day',
  'email_limit_growth_factor',
  'email_limit_max_per_day',
  'email_soft_bounce_count',
  'email_soft_bounce_days',
  'email_alert_warn_bounce_rate',
  'email_alert_pause_bounce_rate',
  'email_alert_auto_pause',
  'email_alert_recipients',
];
let saved: { key: string; value: string }[] = [];

const auditFor = async (action: string, targetId: string) =>
  (await db.select().from(adminAuditLog).where(eq(adminAuditLog.targetId, targetId))).filter(
    (r) => r.action === action,
  );

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  first = await signUpTestOrg('limits-one');
  second = await signUpTestOrg('limits-two');
  ORG = first.orgId;
  OTHER_ORG = second.orgId;
  saved = (await db.select().from(systemSettings)).filter((s) => KEYS.includes(s.key));
});

afterAll(async () => {
  for (const s of saved) await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  await db.delete(systemSettings).where(like(systemSettings.key, 'email_limit_org_%'));
  await removeTestOrg(first);
  await removeTestOrg(second);
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
  vi.unstubAllEnvs();
});

describe('who may change the email sending limits', () => {
  it('support staff can read them', async () => {
    const res = await asSupport('GET', '/admin/deliverability-settings');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['startPerDay']).toBe(200);
    expect(body['growthFactor']).toBe(2);
    expect(body['softBounceCount']).toBe(3);
  });

  it.each([
    ['PUT', '/admin/deliverability-settings', { startPerDay: 10, reason: 'x' }],
    ['PUT', `/admin/deliverability-settings/orgs/${ORG}`, { perDay: 10, reason: 'x' }],
    ['DELETE', `/admin/deliverability-settings/orgs/${ORG}`, { reason: 'x' }],
  ])('support staff cannot %s %s', async (method, path, body) => {
    expect((await asSupport(method, path, body)).status).toBe(403);
  });

  it('nobody without a staff session can read them', async () => {
    expect((await call('GET', '/admin/deliverability-settings', 'nope')).status).toBe(401);
  });
});

describe('changing the limits', () => {
  it('saves a change and records who made it and why', async () => {
    const res = await asSuper('PUT', '/admin/deliverability-settings', {
      startPerDay: 300,
      growthFactor: 1.5,
      reason: 'raise the start',
    });
    expect(res.status).toBe(200);
    const read = (await (await asSuper('GET', '/admin/deliverability-settings')).json()) as Record<string, unknown>;
    expect([read['startPerDay'], read['growthFactor']]).toEqual([300, 1.5]);
    const audit = await auditFor('email_limits.update', 'settings');
    const mine = audit.find((a) => a.actorEmail === ACTOR);
    expect(mine?.reason).toBe('raise the start');
    expect(mine?.beforeState).toMatchObject({ startPerDay: 200 });
    expect(mine?.afterState).toMatchObject({ startPerDay: 300 });
  });

  it.each([
    [{ reason: 'x' }],
    [{ startPerDay: 0, reason: 'x' }],
    [{ growthFactor: 0.5, reason: 'x' }],
    [{ startPerDay: 5 }],
  ])('refuses %j', async (body) => {
    expect((await asSuper('PUT', '/admin/deliverability-settings', body)).status).toBe(400);
  });
});

describe('the alert settings', () => {
  it('are read with their seeded values and changed with the switch and the recipients', async () => {
    const before = (await (await asSuper('GET', '/admin/deliverability-settings')).json()) as Record<string, unknown>;
    expect([before['warnBounceRate'], before['pauseBounceRate'], before['minSends'], before['autoPause']]).toEqual([
      2,
      5,
      100,
      true,
    ]);
    const res = await asSuper('PUT', '/admin/deliverability-settings', {
      pauseBounceRate: 8,
      autoPause: false,
      recipients: ['one@staff.test', 'two@staff.test'],
      reason: 'looser while we warm up',
    });
    expect(res.status).toBe(200);
    const after = (await (await asSuper('GET', '/admin/deliverability-settings')).json()) as Record<string, unknown>;
    expect([after['pauseBounceRate'], after['autoPause'], after['recipients']]).toEqual([
      8,
      false,
      ['one@staff.test', 'two@staff.test'],
    ]);
  });

  it.each([[{ warnBounceRate: 0, reason: 'x' }], [{ recipients: ['not an address'], reason: 'x' }]])(
    'refuses %j',
    async (body) => {
      expect((await asSuper('PUT', '/admin/deliverability-settings', body)).status).toBe(400);
    },
  );
});

describe('a limit for one organisation', () => {
  it('is set, listed, audited and removed, and touches no other organisation', async () => {
    expect(
      (await asSuper('PUT', `/admin/deliverability-settings/orgs/${ORG}`, { perDay: 25, reason: 'vip' })).status,
    ).toBe(200);
    const read = (await (await asSuper('GET', '/admin/deliverability-settings')).json()) as {
      orgLimits: { orgId: string; perDay: number }[];
    };
    expect(read.orgLimits.filter((l) => l.orgId === ORG || l.orgId === OTHER_ORG)).toEqual([
      { orgId: ORG, perDay: 25 },
    ]);
    expect((await auditFor('email_limits.org.set', ORG))[0]?.afterState).toEqual({ perDay: 25 });

    expect((await asSuper('DELETE', `/admin/deliverability-settings/orgs/${ORG}`, { reason: 'done' })).status).toBe(
      200,
    );
    expect((await asSuper('DELETE', `/admin/deliverability-settings/orgs/${ORG}`, { reason: 'again' })).status).toBe(
      404,
    );
    expect(await auditFor('email_limits.org.remove', ORG)).toHaveLength(1);
  });

  it('answers 404 for an organisation that does not exist, and saves nothing', async () => {
    const res = await asSuper('PUT', `/admin/deliverability-settings/orgs/${MISSING_ORG}`, { perDay: 5, reason: 'x' });
    expect(res.status).toBe(404);
    const read = (await (await asSuper('GET', '/admin/deliverability-settings')).json()) as {
      orgLimits: { orgId: string }[];
    };
    expect(read.orgLimits.map((l) => l.orgId)).not.toContain(MISSING_ORG);
  });

  it('answers 404 for an id that is not an organisation id', async () => {
    expect(
      (await asSuper('PUT', '/admin/deliverability-settings/orgs/not-an-id', { perDay: 5, reason: 'x' })).status,
    ).toBe(404);
  });
});
