/**
 * The staff routes of the linked-phone WhatsApp method (ADR 0043): defaults, switches, per-organisation values,
 * linked numbers, pause, proxy and unlink. Needs a live DATABASE_URL and a Redis at REDIS_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminAuditLog, platformConnections, systemSettings, whatsappLinkedSessions } from '../db/index.js';
import { decryptSecret } from '../lib/secrets.js';
import { moveSessionStatusTx } from '../repositories/admin/whatsapp-linked.js';
import { createLinkedConnection } from '../repositories/whatsapp-linked.js';
import { linkedStore, utcDay, walKeys } from '../services/whatsapp-linked-redis.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const ACTOR = 'ops@wal-admin.test';
const PROXY = 'http://proxy-user:proxy-pass@proxy.wal-admin.test:8080';
const BASE = '/admin/whatsapp-linked';
const db = getDb();
let first: TestOrg;
let second: TestOrg;
let numberA = '';
let numberB = '';
let saved: { key: string; value: string }[] = [];

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Admin-Email': ACTOR },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown) => call(method, path, SUPER, body);
const asSupport = (method: string, path: string, body?: unknown) => call(method, path, SUPPORT, body);
const read = async <T>(res: Response) => (await res.json()) as T;

type Settings = {
  enabledGlobal: boolean;
  settings: { name: string; value: string; fallback: string }[];
  orgs: {
    orgId: string;
    orgName: string | null;
    enabled: boolean | null;
    overrides: { name: string; value: string }[];
  }[];
};
type Numbers = { items: Record<string, unknown>[]; nextCursor: string | null };

const valueOf = async (name: string) =>
  (await read<Settings>(await asSuper('GET', '/settings'))).settings.find((s) => s.name === name)?.value;
const auditFor = async (action: string, targetId: string) =>
  (await db.select().from(adminAuditLog).where(eq(adminAuditLog.targetId, targetId))).filter(
    (r) => r.action === action,
  );
const sessionOf = async (id: string) =>
  (await db.select().from(whatsappLinkedSessions).where(eq(whatsappLinkedSessions.connectionId, id)))[0];

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  first = await signUpTestOrg('wal-admin-one');
  second = await signUpTestOrg('wal-admin-two');
  numberA = await createLinkedConnection(db, { orgId: first.orgId, name: 'Linked WhatsApp phone' });
  numberB = await createLinkedConnection(db, { orgId: second.orgId, name: 'Linked WhatsApp phone' });
  for (const id of [numberA, numberB]) {
    await db
      .update(whatsappLinkedSessions)
      .set({ status: 'active' })
      .where(eq(whatsappLinkedSessions.connectionId, id));
    await db.update(platformConnections).set({ status: 'active' }).where(eq(platformConnections.id, id));
  }
  saved = (await db.select().from(systemSettings)).filter(
    (s) => s.key.startsWith('wal_') && !s.key.startsWith('wal_org_') && !s.key.startsWith('wal_enabled_org_'),
  );
}, 120_000);

afterAll(async () => {
  for (const s of saved) await db.update(systemSettings).set({ value: s.value }).where(eq(systemSettings.key, s.key));
  for (const o of [first, second]) {
    await db.delete(systemSettings).where(like(systemSettings.key, `wal_org_${o.orgId}_%`));
    await db.delete(systemSettings).where(eq(systemSettings.key, `wal_enabled_org_${o.orgId}`));
    await db.delete(whatsappLinkedSessions).where(eq(whatsappLinkedSessions.orgId, o.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, o.orgId));
    await removeTestOrg(o);
  }
  if (!saved.some((s) => s.key === 'wal_enabled_global')) {
    await db.delete(systemSettings).where(eq(systemSettings.key, 'wal_enabled_global'));
  }
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
  vi.unstubAllEnvs();
});

describe('who may use the staff screens', () => {
  it('support staff can read the settings and the numbers', async () => {
    const settings = await asSupport('GET', '/settings');
    expect(settings.status).toBe(200);
    expect((await read<Settings>(settings)).settings.length).toBeGreaterThan(10);
    expect((await asSupport('GET', '/numbers')).status).toBe(200);
  });

  it.each([
    ['PUT', '/settings', { values: { default_daily_cap: 10 }, reason: 'x' }],
    ['PUT', '/switch', { enabled: true, reason: 'x' }],
    ['PUT', '/orgs/3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09/switch', { enabled: true, reason: 'x' }],
    ['PUT', '/orgs/3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09/settings/default_daily_cap', { value: 5, reason: 'x' }],
    ['DELETE', '/orgs/3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09/settings/default_daily_cap', { reason: 'x' }],
    ['PUT', '/numbers/3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09/proxy', { proxy: null, reason: 'x' }],
    ['POST', '/numbers/3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09/unlink', { reason: 'x' }],
  ])('support staff cannot %s %s', async (method, path, body) => {
    expect((await asSupport(method, path, body)).status).toBe(403);
  });

  it('nobody without a staff session can read them', async () => {
    expect((await call('GET', '/settings', 'nope')).status).toBe(401);
    expect((await call('GET', '/numbers', 'nope')).status).toBe(401);
  });
});

describe('the defaults', () => {
  it('saves a change and records who made it and why', async () => {
    const res = await asSuper('PUT', '/settings', {
      values: { default_daily_cap: 33, typing_enabled: true, quiet_start: '22:30' },
      reason: 'Trial with a lower cap',
    });
    expect(res.status).toBe(200);
    expect(await valueOf('default_daily_cap')).toBe('33');
    expect(await valueOf('typing_enabled')).toBe('true');
    expect(await valueOf('quiet_start')).toBe('22:30');
    const [entry] = await auditFor('whatsapp_linked.settings.update', 'settings');
    expect(entry?.actorEmail).toBe(ACTOR);
    expect(entry?.reason).toBe('Trial with a lower cap');
    expect((entry?.afterState as Record<string, unknown>)['default_daily_cap']).toBe('33');
  });

  it('refuses a value that does not fit, and saves none of the others', async () => {
    const before = await valueOf('burst_size');
    for (const values of [
      { burst_size: 5, default_daily_cap: 'lots' },
      { default_daily_cap: 0 },
      { default_daily_cap: 1_000_000 },
      { quiet_start: '25:00' },
      { time_zone: 'Mars/Olympus' },
      { typing_enabled: 'maybe' },
      { not_a_setting: 1 },
      { cooldown_min_seconds: 500, cooldown_max_seconds: 100 },
    ]) {
      expect((await asSuper('PUT', '/settings', { values, reason: 'x' })).status).toBe(400);
    }
    expect(await valueOf('burst_size')).toBe(before);
  });

  it('needs a reason and something to change', async () => {
    expect((await asSuper('PUT', '/settings', { values: { burst_size: 9 }, reason: '  ' })).status).toBe(400);
    expect((await asSuper('PUT', '/settings', { values: {}, reason: 'x' })).status).toBe(400);
  });

  it('writes no entry when nothing changed', async () => {
    const value = Number(await valueOf('held_max_days'));
    await asSuper('PUT', '/settings', { values: { held_max_days: value }, reason: 'same value' });
    const same = (await auditFor('whatsapp_linked.settings.update', 'settings')).filter(
      (e) => e.reason === 'same value',
    );
    expect(same).toHaveLength(0);
  });
});

describe('the switches', () => {
  it('turns the method on and off for everyone', async () => {
    expect((await asSuper('PUT', '/switch', { enabled: true, reason: 'Go live' })).status).toBe(200);
    expect((await read<Settings>(await asSuper('GET', '/settings'))).enabledGlobal).toBe(true);
    await asSuper('PUT', '/switch', { enabled: false, reason: 'Back off' });
    expect((await read<Settings>(await asSuper('GET', '/settings'))).enabledGlobal).toBe(false);
    expect(await auditFor('whatsapp_linked.switch.global', 'switch')).toHaveLength(2);
  });

  it('turns it on for one organisation, and takes that away again', async () => {
    const path = `/orgs/${first.orgId}/switch`;
    expect((await asSuper('PUT', path, { enabled: true, reason: 'Pilot customer' })).status).toBe(200);
    const on = (await read<Settings>(await asSuper('GET', '/settings'))).orgs.find((o) => o.orgId === first.orgId);
    expect(on?.enabled).toBe(true);
    expect(on?.orgName).toBeTruthy();
    expect((await asSuper('PUT', path, { enabled: null, reason: 'Pilot over' })).status).toBe(200);
    const gone = (await read<Settings>(await asSuper('GET', '/settings'))).orgs.find((o) => o.orgId === first.orgId);
    expect(gone).toBeUndefined();
    expect(await auditFor('whatsapp_linked.switch.org', first.orgId)).toHaveLength(2);
  });

  it('answers 404 for an organisation that does not exist', async () => {
    const missing = '3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09';
    expect((await asSuper('PUT', `/orgs/${missing}/switch`, { enabled: true, reason: 'x' })).status).toBe(404);
    expect((await asSuper('PUT', '/orgs/not-an-id/switch', { enabled: true, reason: 'x' })).status).toBe(404);
  });
});

describe('values of one organisation', () => {
  const path = () => `/orgs/${first.orgId}/settings/default_daily_cap`;

  it('sets one with a reason, lists it, and removes it', async () => {
    expect((await asSuper('PUT', path(), { value: 12, reason: 'Small customer' })).status).toBe(200);
    const org = (await read<Settings>(await asSuper('GET', '/settings'))).orgs.find((o) => o.orgId === first.orgId);
    expect(org?.overrides).toEqual([{ name: 'default_daily_cap', value: '12' }]);
    const [entry] = await auditFor('whatsapp_linked.override.set', first.orgId);
    expect(entry?.reason).toBe('Small customer');
    expect((await asSuper('DELETE', path(), { reason: 'Back to default' })).status).toBe(200);
    expect(await auditFor('whatsapp_linked.override.remove', first.orgId)).toHaveLength(1);
    expect((await asSuper('DELETE', path(), { reason: 'again' })).status).toBe(404);
  });

  it('refuses a bad value, an unknown setting and an unknown organisation', async () => {
    expect((await asSuper('PUT', path(), { value: 'lots', reason: 'x' })).status).toBe(400);
    expect((await asSuper('PUT', `/orgs/${first.orgId}/settings/nope`, { value: 1, reason: 'x' })).status).toBe(400);
    const missing = '3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09';
    expect(
      (await asSuper('PUT', `/orgs/${missing}/settings/default_daily_cap`, { value: 3, reason: 'x' })).status,
    ).toBe(404);
  });

  it('checks a pair of values against what the organisation already has', async () => {
    await asSuper('PUT', `/orgs/${first.orgId}/settings/cooldown_max_seconds`, { value: 200, reason: 'pair' });
    const res = await asSuper('PUT', `/orgs/${first.orgId}/settings/cooldown_min_seconds`, {
      value: 900,
      reason: 'pair',
    });
    expect(res.status).toBe(400);
  });
});

describe('linked numbers', () => {
  it('lists the numbers of every organisation with today\u2019s sends and the breaker', async () => {
    const store = linkedStore();
    await store.set(walKeys(first.orgId, numberA).daily(utcDay(Date.now())), '7', 'EX', 60);
    await store.set(walKeys(first.orgId, numberA).circuit, '1', 'EX', 60);
    const { items } = await read<Numbers>(await asSuper('GET', '/numbers?limit=100'));
    const a = items.find((n) => n['id'] === numberA);
    const b = items.find((n) => n['id'] === numberB);
    expect(a).toMatchObject({ orgId: first.orgId, status: 'active', sentToday: 7, breakerOpen: true, hasProxy: false });
    expect(a?.['orgName']).toBeTruthy();
    expect(b).toMatchObject({ orgId: second.orgId, sentToday: 0, breakerOpen: false });
    await store.del(walKeys(first.orgId, numberA).daily(utcDay(Date.now())), walKeys(first.orgId, numberA).circuit);
  });

  it('reads one page at a time', async () => {
    const page = await read<Numbers>(await asSuper('GET', '/numbers?limit=1'));
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeTruthy();
    const next = await read<Numbers>(await asSuper('GET', `/numbers?limit=1&cursor=${page.nextCursor}`));
    expect(next.items[0]?.['id']).not.toBe(page.items[0]?.['id']);
    expect((await asSuper('GET', '/numbers?cursor=garbage')).status).toBe(400);
  });
});

describe('pause and resume', () => {
  it('lets support staff pause a number and resume it, with an entry each time', async () => {
    const pause = await asSupport('POST', `/numbers/${numberA}/pause`, { reason: 'Customer asked' });
    expect(pause.status).toBe(200);
    expect((await sessionOf(numberA))?.status).toBe('paused');
    expect((await asSupport('POST', `/numbers/${numberA}/pause`, { reason: 'again' })).status).toBe(409);
    expect((await asSupport('POST', `/numbers/${numberA}/resume`, { reason: 'Fixed' })).status).toBe(200);
    expect((await sessionOf(numberA))?.status).toBe('active');
    expect(await auditFor('whatsapp_linked.number.pause', numberA)).toHaveLength(1);
    expect(await auditFor('whatsapp_linked.number.resume', numberA)).toHaveLength(1);
  });

  it('answers 404 for a number that does not exist and needs a reason', async () => {
    const missing = '3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09';
    expect((await asSuper('POST', `/numbers/${missing}/pause`, { reason: 'x' })).status).toBe(404);
    expect((await asSuper('POST', `/numbers/${numberA}/pause`, {})).status).toBe(400);
  });
});

describe('a number that changes state at the same time', () => {
  it('is not overwritten by a pause that started from an older state', async () => {
    await db
      .update(whatsappLinkedSessions)
      .set({ status: 'needs_relink' })
      .where(eq(whatsappLinkedSessions.connectionId, numberA));
    const moved = await db.transaction((tx) => moveSessionStatusTx(tx, numberA, { from: 'active', to: 'paused' }));
    expect(moved).toBe(false);
    expect((await sessionOf(numberA))?.status).toBe('needs_relink');
  });

  it('is refused in plain words, with no entry', async () => {
    const res = await asSupport('POST', `/numbers/${numberA}/pause`, { reason: 'Too late' });
    expect(res.status).toBe(409);
    const { error } = await read<{ error: string }>(res);
    expect(error).toContain('Link again');
    expect(error).not.toContain('needs_relink');
    expect(
      (await auditFor('whatsapp_linked.number.pause', numberA)).filter((e) => e.reason === 'Too late'),
    ).toHaveLength(0);
    await db
      .update(whatsappLinkedSessions)
      .set({ status: 'active' })
      .where(eq(whatsappLinkedSessions.connectionId, numberA));
  });
});

describe('the proxy', () => {
  it('stores it encrypted and never shows it again', async () => {
    const res = await asSuper('PUT', `/numbers/${numberA}/proxy`, { proxy: PROXY, reason: 'Fixed address' });
    expect(res.status).toBe(200);
    const stored = (await sessionOf(numberA))?.proxyEnc ?? '';
    expect(stored).not.toContain('proxy.wal-admin.test');
    expect(decryptSecret(stored)).toBe(PROXY);
    const body = await (await asSuper('GET', '/numbers?limit=100')).text();
    expect(body).not.toContain('proxy.wal-admin.test');
    expect(body).not.toContain('proxy-pass');
    expect((JSON.parse(body) as Numbers).items.find((n) => n['id'] === numberA)?.['hasProxy']).toBe(true);
    const all = await db.select().from(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
    expect(JSON.stringify(all)).not.toContain('proxy.wal-admin.test');
  });

  it('records a replace and a clear, and refuses an address that is not http or https', async () => {
    expect(
      (await asSuper('PUT', `/numbers/${numberA}/proxy`, { proxy: 'socks5://x.test:1', reason: 'x' })).status,
    ).toBe(400);
    expect((await asSuper('PUT', `/numbers/${numberA}/proxy`, { proxy: 'not a url', reason: 'x' })).status).toBe(400);
    await asSuper('PUT', `/numbers/${numberA}/proxy`, { proxy: 'https://other.wal-admin.test:443', reason: 'New one' });
    const [replaced] = (await auditFor('whatsapp_linked.number.proxy', numberA)).filter((e) => e.reason === 'New one');
    expect(replaced?.afterState).toEqual({ proxy: 'replaced' });
    expect((await asSuper('PUT', `/numbers/${numberA}/proxy`, { proxy: null, reason: 'Direct again' })).status).toBe(
      200,
    );
    expect((await sessionOf(numberA))?.proxyEnc).toBeNull();
  });
});

describe('unlinking', () => {
  it('unlinks any organisation\u2019s number and records it', async () => {
    const res = await asSuper('POST', `/numbers/${numberB}/unlink`, { reason: 'Customer left' });
    expect(res.status).toBe(200);
    const session = await sessionOf(numberB);
    expect(session?.status ?? 'gone').not.toBe('active');
    expect(session?.credsEnc ?? null).toBeNull();
    const [conn] = await db
      .select()
      .from(platformConnections)
      .where(inArray(platformConnections.id, [numberB]));
    expect(conn?.status ?? 'disconnected').toBe('disconnected');
    const [entry] = await auditFor('whatsapp_linked.number.unlink', numberB);
    expect(entry?.reason).toBe('Customer left');
    const { items } = await read<Numbers>(await asSuper('GET', '/numbers?limit=100'));
    expect(items.find((n) => n['id'] === numberB)).toBeUndefined();
    expect((await asSuper('POST', `/numbers/${numberB}/unlink`, { reason: 'again' })).status).toBe(404);
  });
});
