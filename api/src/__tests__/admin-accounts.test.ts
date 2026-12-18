/**
 * Admin panel staff accounts: sign-in, invite, password reset, sessions and the audit log.
 * Requires a live DATABASE_URL. Every row it creates uses an email that ends in `@admin-accounts.test`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminUsers, adminAuditLog } from '../db/index.js';
import { eq, like } from 'drizzle-orm';
import { createHash } from 'crypto';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail }));

const DOMAIN = '@admin-accounts.test';
const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const suffix = Date.now();
const email = (name: string) => `${name}-${suffix}${DOMAIN}`;

const call = (method: string, path: string, opts: { key?: string; body?: unknown; actor?: string } = {}) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.key && { Authorization: `Bearer ${opts.key}` }),
        ...(opts.actor && { 'X-Admin-Email': opts.actor }),
      },
      ...(opts.body !== undefined && { body: JSON.stringify(opts.body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown) =>
  call(method, path, { key: SUPER, body, actor: `root${DOMAIN}` });

beforeAll(() => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  vi.stubEnv('ADMIN_APP_URL', 'https://admin.example.test');
});

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  await db.delete(adminAuditLog).where(like(adminAuditLog.actorEmail, `%${DOMAIN}`));
  await db.delete(adminUsers).where(like(adminUsers.email, `%${DOMAIN}`));
});

beforeEach(() => {
  sendEmail.mockReset();
  sendEmail.mockResolvedValue('id');
});

/** The link the person receives is the only place the raw token exists. */
const tokenFromEmail = () => /\?token=([\w-]+)/.exec(sendEmail.mock.calls.at(-1)![0].text as string)![1]!;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

async function inviteAndActivate(name: string, role: 'super_admin' | 'support' | 'growth' = 'support') {
  const created = await asSuper('POST', '/admin/admin-users', { email: email(name), name, role });
  expect(created.status).toBe(201);
  const token = tokenFromEmail();
  const row = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.email, email(name)) });
  const setup = await call('POST', '/admin/auth/setup', {
    body: { token, password: 'a-long-password-1' },
  });
  expect(setup.status).toBe(200);
  return row!.id;
}

describe('access', () => {
  it('rejects a request with no token, a wrong token, or a support key on a super-admin route', async () => {
    expect((await call('GET', '/admin/admin-users')).status).toBe(401);
    expect((await call('GET', '/admin/admin-users', { key: 'nope' })).status).toBe(401);
    expect((await call('GET', '/admin/admin-users', { key: SUPPORT })).status).toBe(403);
    expect((await call('GET', '/admin/sessions', { key: SUPPORT })).status).toBe(403);
  });
});

describe('inviting a staff member', () => {
  it('creates the account with an invite, emails the setup link and records it in the audit log', async () => {
    const res = await asSuper('POST', '/admin/admin-users', {
      email: email('invitee'),
      name: 'Invitee',
      role: 'growth',
    });
    expect(res.status).toBe(201);
    const { adminUser } = (await res.json()) as { adminUser: { id: string; email: string; role: string } };
    expect(adminUser).toMatchObject({ email: email('invitee'), role: 'growth' });
    const row = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.id, adminUser.id) });
    const inviteToken = tokenFromEmail();
    expect(row?.inviteToken).toBe(sha256(inviteToken));
    expect(row?.passwordHash).toBeNull();
    expect(sendEmail.mock.calls[0]?.[0]).toMatchObject({ to: email('invitee') });
    expect(sendEmail.mock.calls[0]?.[0].text).toContain(`https://admin.example.test/setup?token=${inviteToken}`);
    const audit = (await (await call('GET', `/admin/audit-log?targetId=${adminUser.id}`, { key: SUPPORT })).json()) as {
      entries: { action: string; actorEmail: string }[];
    };
    expect(audit.entries[0]).toMatchObject({ action: 'admin_user.invite', actorEmail: `root${DOMAIN}` });
  });

  it('refuses a duplicate email and an invalid body', async () => {
    await asSuper('POST', '/admin/admin-users', { email: email('dup'), name: 'Dup', role: 'support' });
    expect(
      (await asSuper('POST', '/admin/admin-users', { email: email('dup'), name: 'Dup', role: 'support' })).status,
    ).toBe(409);
    expect(
      (await asSuper('POST', '/admin/admin-users', { email: 'not-an-email', name: 'x', role: 'support' })).status,
    ).toBe(400);
  });

  it('lists active staff with whether an invite is pending, and hides deactivated ones', async () => {
    await asSuper('POST', '/admin/admin-users', { email: email('listed'), name: 'Listed', role: 'support' });
    const gone = await asSuper('POST', '/admin/admin-users', { email: email('gone'), name: 'Gone', role: 'support' });
    const goneId = ((await gone.json()) as { adminUser: { id: string } }).adminUser.id;
    expect((await asSuper('DELETE', `/admin/admin-users/${goneId}`)).status).toBe(200);
    const body = (await (await asSuper('GET', '/admin/admin-users')).json()) as {
      users: { email: string; invitePending: boolean }[];
    };
    const mine = body.users.filter((u) => u.email.endsWith(DOMAIN));
    expect(mine.find((u) => u.email === email('listed'))?.invitePending).toBe(true);
    expect(mine.find((u) => u.email === email('gone'))).toBeUndefined();
  });

  it('updates a role and name, and refuses an empty update or an unknown id', async () => {
    const id = await inviteAndActivate('patched');
    const res = await asSuper('PATCH', `/admin/admin-users/${id}`, { role: 'growth', name: 'Renamed' });
    expect(((await res.json()) as { adminUser: { role: string; name: string } }).adminUser).toMatchObject({
      role: 'growth',
      name: 'Renamed',
    });
    expect((await asSuper('PATCH', `/admin/admin-users/${id}`, {})).status).toBe(400);
    expect(
      (await asSuper('PATCH', '/admin/admin-users/00000000-0000-0000-0000-000000000000', { name: 'x' })).status,
    ).toBe(404);
    expect((await asSuper('DELETE', '/admin/admin-users/00000000-0000-0000-0000-000000000000')).status).toBe(404);
  });

  it('resends an invite with a fresh token only while the account is not yet active', async () => {
    const pending = await asSuper('POST', '/admin/admin-users', {
      email: email('resend'),
      name: 'Resend',
      role: 'support',
    });
    const id = ((await pending.json()) as { adminUser: { id: string } }).adminUser.id;
    const before = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.id, id) });
    expect((await asSuper('POST', `/admin/admin-users/${id}/resend-invite`)).status).toBe(200);
    const after = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.id, id) });
    expect(after?.inviteToken).not.toBe(before?.inviteToken);

    const activeId = await inviteAndActivate('resend-active');
    expect((await asSuper('POST', `/admin/admin-users/${activeId}/resend-invite`)).status).toBe(409);
    expect(
      (await asSuper('POST', '/admin/admin-users/00000000-0000-0000-0000-000000000000/resend-invite')).status,
    ).toBe(404);
  });
});

describe('accepting an invite', () => {
  it('greets the invitee, sets the password, and then refuses the same link', async () => {
    await asSuper('POST', '/admin/admin-users', { email: email('setup'), name: 'Setup', role: 'support' });
    const token = tokenFromEmail();
    const row = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.email, email('setup')) });
    expect(await (await call('GET', `/admin/auth/setup?token=${token}`)).json()).toEqual({
      name: 'Setup',
      email: email('setup'),
      role: 'support',
    });
    expect((await call('POST', '/admin/auth/setup', { body: { token, password: 'short' } })).status).toBe(400);
    expect((await call('POST', '/admin/auth/setup', { body: { token, password: 'a-long-password-1' } })).status).toBe(
      200,
    );
    const done = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.id, row!.id) });
    expect(done?.passwordHash).toBeTruthy();
    expect(done?.inviteToken).toBeNull();
    expect((await call('GET', `/admin/auth/setup?token=${token}`)).status).toBe(404);
    expect((await call('GET', '/admin/auth/setup')).status).toBe(400);
  });

  it('refuses an expired invite', async () => {
    await asSuper('POST', '/admin/admin-users', { email: email('expired'), name: 'Expired', role: 'support' });
    const token = tokenFromEmail();
    const db = getDb();
    const row = await db.query.adminUsers.findFirst({ where: eq(adminUsers.email, email('expired')) });
    await db
      .update(adminUsers)
      .set({ inviteExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(adminUsers.id, row!.id));
    expect((await call('GET', `/admin/auth/setup?token=${token}`)).status).toBe(410);
    expect((await call('POST', '/admin/auth/setup', { body: { token, password: 'a-long-password-1' } })).status).toBe(
      410,
    );
  });
});

describe('signing in', () => {
  it('reports whether the system is still in bootstrap mode', async () => {
    const body = (await (await call('GET', '/admin/auth/status')).json()) as { bootstrapOnly: boolean };
    expect(typeof body.bootstrapOnly).toBe('boolean');
  });

  it('asks for a code by email, then issues a session that can be listed, used and revoked', async () => {
    const userId = await inviteAndActivate('signin');
    expect(
      (await call('POST', '/admin/auth/login', { body: { email: email('signin'), password: 'wrong-password-1' } }))
        .status,
    ).toBe(401);
    expect(
      (await call('POST', '/admin/auth/login', { body: { email: email('nobody'), password: 'a-long-password-1' } }))
        .status,
    ).toBe(401);
    expect((await call('POST', '/admin/auth/login', { body: { email: email('signin') } })).status).toBe(400);

    sendEmail.mockClear();
    const login = await call('POST', '/admin/auth/login', {
      body: { email: email('signin'), password: 'a-long-password-1' },
    });
    expect(login.status).toBe(200);
    const { pendingToken } = (await login.json()) as { step: string; pendingToken: string };
    const code = /is: (\d{6})/.exec(sendEmail.mock.calls[0]![0].text as string)![1]!;

    expect((await call('POST', '/admin/auth/verify', { body: { pendingToken, code: '000000' } })).status).toBe(401);
    expect((await call('POST', '/admin/auth/verify', { body: { pendingToken: 'junk', code } })).status).toBe(401);
    const verified = await call('POST', '/admin/auth/verify', { body: { pendingToken, code } });
    expect(verified.status).toBe(200);
    const session = (await verified.json()) as { token: string; role: string; email: string };
    expect(session).toMatchObject({ role: 'admin', email: email('signin') });

    expect((await call('GET', '/admin/audit-log', { key: session.token })).status).toBe(200);
    const sessions = (await (await asSuper('GET', '/admin/sessions')).json()) as {
      sessions: { id: string; email: string; revokedAt: string | null }[];
    };
    const mine = sessions.sessions.find((s) => s.email === email('signin'));
    expect(mine).toBeDefined();
    expect((await asSuper('POST', `/admin/sessions/${mine!.id}/revoke`)).status).toBe(200);
    expect((await call('GET', '/admin/audit-log', { key: session.token })).status).toBe(401);
    expect((await asSuper('POST', '/admin/sessions/00000000-0000-0000-0000-000000000000/revoke')).status).toBe(404);
    const row = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.id, userId) });
    expect(row?.lastLoginAt).toBeTruthy();
  });

  it('revokes the session on logout', async () => {
    await inviteAndActivate('logout');
    const login = await call('POST', '/admin/auth/login', {
      body: { email: email('logout'), password: 'a-long-password-1' },
    });
    const { pendingToken } = (await login.json()) as { pendingToken: string };
    const code = /is: (\d{6})/.exec(sendEmail.mock.calls.at(-1)![0].text as string)![1]!;
    const { token } = (await (await call('POST', '/admin/auth/verify', { body: { pendingToken, code } })).json()) as {
      token: string;
    };
    expect((await call('POST', '/admin/auth/logout', { key: token })).status).toBe(200);
    expect((await call('GET', '/admin/audit-log', { key: token })).status).toBe(401);
    expect((await call('POST', '/admin/auth/logout')).status).toBe(200);
  });

  it('refuses sign-in for a deactivated account', async () => {
    const id = await inviteAndActivate('deactivated');
    expect((await asSuper('DELETE', `/admin/admin-users/${id}`)).status).toBe(200);
    expect(
      (
        await call('POST', '/admin/auth/login', {
          body: { email: email('deactivated'), password: 'a-long-password-1' },
        })
      ).status,
    ).toBe(401);
  });
});

describe('password reset', () => {
  it('emails a link, accepts a new password once, and signs in with it', async () => {
    await inviteAndActivate('reset');
    sendEmail.mockClear();
    expect((await call('POST', '/admin/auth/forgot', { body: { email: email('reset') } })).status).toBe(200);
    const row = await getDb().query.adminUsers.findFirst({ where: eq(adminUsers.email, email('reset')) });
    const token = tokenFromEmail();
    expect(row?.resetToken).toBe(sha256(token));
    expect(sendEmail.mock.calls[0]?.[0].text).toContain(`/reset-password?token=${token}`);
    expect(await (await call('GET', `/admin/auth/reset?token=${token}`)).json()).toEqual({
      name: 'reset',
      email: email('reset'),
    });
    expect((await call('POST', '/admin/auth/reset', { body: { token, password: 'short' } })).status).toBe(400);
    expect(
      (await call('POST', '/admin/auth/reset', { body: { token, password: 'brand-new-password-2' } })).status,
    ).toBe(200);
    expect((await call('POST', '/admin/auth/reset', { body: { token, password: 'another-password-3' } })).status).toBe(
      404,
    );
    expect(
      (await call('POST', '/admin/auth/login', { body: { email: email('reset'), password: 'brand-new-password-2' } }))
        .status,
    ).toBe(200);
  });

  it('answers 200 without sending anything for an unknown address or an account that never set a password', async () => {
    await asSuper('POST', '/admin/admin-users', { email: email('nopass'), name: 'NoPass', role: 'support' });
    sendEmail.mockClear();
    expect((await call('POST', '/admin/auth/forgot', { body: { email: email('unknown') } })).status).toBe(200);
    expect((await call('POST', '/admin/auth/forgot', { body: { email: email('nopass') } })).status).toBe(200);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('refuses an expired or unknown reset link', async () => {
    await inviteAndActivate('reset-expired');
    await call('POST', '/admin/auth/forgot', { body: { email: email('reset-expired') } });
    const token = tokenFromEmail();
    const db = getDb();
    const row = await db.query.adminUsers.findFirst({ where: eq(adminUsers.email, email('reset-expired')) });
    await db
      .update(adminUsers)
      .set({ resetTokenExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(adminUsers.id, row!.id));
    expect((await call('GET', `/admin/auth/reset?token=${token}`)).status).toBe(410);
    expect(
      (await call('POST', '/admin/auth/reset', { body: { token, password: 'brand-new-password-2' } })).status,
    ).toBe(410);
    expect((await call('GET', '/admin/auth/reset?token=unknown')).status).toBe(404);
    expect((await call('GET', '/admin/auth/reset')).status).toBe(400);
  });
});

describe('audit log', () => {
  it('filters by action prefix and caps the page size', async () => {
    const id = await inviteAndActivate('audited');
    await asSuper('PATCH', `/admin/admin-users/${id}`, { name: 'Audited 2' });
    const filtered = (await (
      await call('GET', `/admin/audit-log?targetId=${id}&action=admin_user.upd`, { key: SUPPORT })
    ).json()) as { entries: { action: string }[]; total: number };
    expect(filtered.entries.map((e) => e.action)).toEqual(['admin_user.update']);
    expect(filtered.total).toBe(1);
    const capped = (await (await call('GET', '/admin/audit-log?limit=9999', { key: SUPPORT })).json()) as {
      entries: unknown[];
    };
    expect(capped.entries.length).toBeLessThanOrEqual(200);
  });
});
