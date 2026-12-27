/** Staff choose which email company new sending domains are registered with. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminAuditLog, systemSettings } from '../db/index.js';
import { readActiveEmailProvider } from '../services/email-provider-setting.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const ACTOR = 'ops@email-providers.test';
const KEY = 'active_email_provider';
const db = getDb();
let saved: string | undefined;

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Admin-Email': ACTOR },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const setActive = (provider: string, key = SUPER) =>
  call('PUT', '/admin/email-providers/active', key, { provider, reason: 'testing' });

type Overview = { providers: { name: string; active: boolean; configured: boolean }[] };

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  saved = (await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, KEY) }))?.value;
});

beforeEach(async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('RESEND_API_KEY', 're_test');
  await db.update(systemSettings).set({ value: 'resend' }).where(eq(systemSettings.key, KEY));
});

afterAll(async () => {
  if (saved !== undefined) await db.update(systemSettings).set({ value: saved }).where(eq(systemSettings.key, KEY));
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
  vi.unstubAllEnvs();
});

describe('the email provider setting', () => {
  it('is resend until staff change it', async () => {
    expect(await readActiveEmailProvider(db)).toBe('resend');
  });

  it('lists the providers that can hold sending domains, which one is active, and whether each is set up here', async () => {
    const res = await call('GET', '/admin/email-providers', SUPER);
    expect(res.status).toBe(200);
    const { providers } = (await res.json()) as Overview;
    const names = providers.map((p) => p.name);
    expect(names).toContain('resend');
    expect(names).not.toContain('smtp');
    expect(providers.find((p) => p.name === 'resend')).toMatchObject({ active: true, configured: true });
  });

  it('shows a provider that has no key as not set up', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const { providers } = (await (await call('GET', '/admin/email-providers', SUPER)).json()) as Overview;
    expect(providers.find((p) => p.name === 'resend')?.configured).toBe(false);
  });

  it('changes the active provider, records who did it and why, and keeps the old value in the audit', async () => {
    expect((await setActive('fake')).status).toBe(200);
    expect(await readActiveEmailProvider(db)).toBe('fake');
    const rows = await db.select().from(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
    const row = rows.find((r) => r.action === 'email_provider.active');
    expect(row).toMatchObject({ targetId: 'fake', reason: 'testing' });
    expect(row?.beforeState).toEqual({ active: 'resend' });
    expect(row?.afterState).toEqual({ active: 'fake' });
  });

  it('refuses a provider that does not exist, or one that cannot hold domains, or one with no key', async () => {
    expect((await setActive('nope')).status).toBe(400);
    expect((await setActive('smtp')).status).toBe(400);
    vi.stubEnv('RESEND_API_KEY', '');
    const res = await setActive('resend');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/not set up/i);
    expect(await readActiveEmailProvider(db)).toBe('resend');
  });

  it('lets only a super admin change it, and needs a reason', async () => {
    expect((await setActive('fake', SUPPORT)).status).toBe(403);
    expect((await call('PUT', '/admin/email-providers/active', SUPER, { provider: 'fake', reason: ' ' })).status).toBe(
      400,
    );
    expect((await call('GET', '/admin/email-providers', SUPPORT)).status).toBe(200);
    expect(await readActiveEmailProvider(db)).toBe('resend');
  });

  it('cannot be changed from the general settings page, which would skip the checks', async () => {
    const res = await call('PATCH', `/admin/system-settings/${KEY}`, SUPER, { value: 'fake' });
    expect(res.status).toBe(400);
    expect(await readActiveEmailProvider(db)).toBe('resend');
  });
});
