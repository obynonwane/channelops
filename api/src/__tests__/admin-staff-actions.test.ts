/**
 * Admin panel: organisation deletion with dual approval, impersonation, system settings and moderation signals.
 * Requires a live DATABASE_URL. Test rows are keyed by a per-run suffix and removed afterwards.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  orgs,
  users,
  adminApprovalQueue,
  adminImpersonationSessions,
  adminAuditLog,
  adminUsers,
  adminSessions,
  systemSettings,
  blockList,
  announcements,
  spaces,
  channels,
  partners,
  platformConnections,
  deliveryLog,
} from '../db/index.js';
import { eq, inArray, like } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail }));

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const suffix = Date.now();
const orgIds: string[] = [];
const SETTING = `admin_test_setting_${suffix}`;

const call = (method: string, path: string, key: string, body?: unknown, actor = 'first@admin-actions.test') =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Admin-Email': actor },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown, actor?: string) =>
  call(method, path, SUPER, body, actor);
const asSupport = (method: string, path: string, body?: unknown) => call(method, path, SUPPORT, body);

/** A named super admin with a real session, as the admin panel signs people in. */
async function signInAsSuperAdmin(name: string) {
  const address = `${name}-${suffix}@admin-actions.test`;
  await getDb()
    .insert(adminUsers)
    .values({ email: address, name, role: 'super_admin', passwordHash: await bcrypt.hash('a-long-password-1', 4) });
  const login = await app.fetch(
    new Request('http://localhost/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: address, password: 'a-long-password-1' }),
    }),
  );
  const { pendingToken } = (await login.json()) as { pendingToken: string };
  const code = /is: (\d{6})/.exec(sendEmail.mock.calls.at(-1)![0].text as string)![1]!;
  const verified = await app.fetch(
    new Request('http://localhost/admin/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pendingToken, code }),
    }),
  );
  return { address, token: ((await verified.json()) as { token: string }).token };
}

async function makeOrg(name: string) {
  const [row] = await getDb()
    .insert(orgs)
    .values({ name: `${name} ${suffix}`, slug: `admin-actions-test-${name}-${suffix}` })
    .returning();
  orgIds.push(row!.id);
  return row!;
}

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  sendEmail.mockResolvedValue('id');
  await getDb().insert(systemSettings).values({ key: SETTING, value: 'one', description: 'test setting' });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  await db.delete(systemSettings).where(eq(systemSettings.key, SETTING));
  await db.delete(adminSessions).where(like(adminSessions.email, '%@admin-actions.test'));
  await db.delete(adminUsers).where(like(adminUsers.email, '%@admin-actions.test'));
  await db.delete(adminAuditLog).where(like(adminAuditLog.actorEmail, '%@admin-actions.test'));
  if (orgIds.length) {
    await db
      .delete(deliveryLog)
      .where(
        inArray(
          deliveryLog.announcementId,
          db.select({ id: announcements.id }).from(announcements).where(inArray(announcements.orgId, orgIds)),
        ),
      );
    await db.delete(announcements).where(inArray(announcements.orgId, orgIds));
    await db.delete(channels).where(inArray(channels.orgId, orgIds));
    await db.delete(platformConnections).where(inArray(platformConnections.orgId, orgIds));
    await db.delete(blockList).where(inArray(blockList.orgId, orgIds));
    await db.delete(adminImpersonationSessions).where(inArray(adminImpersonationSessions.orgId, orgIds));
    await db.delete(adminApprovalQueue).where(inArray(adminApprovalQueue.orgId, orgIds));
    await db.delete(spaces).where(inArray(spaces.orgId, orgIds));
    await db.delete(users).where(inArray(users.orgId, orgIds));
    await db.delete(orgs).where(inArray(orgs.id, orgIds));
  }
});

describe('organisation deletion', () => {
  let reviewer: { address: string; token: string };
  beforeAll(async () => {
    reviewer = await signInAsSuperAdmin('reviewer');
  }, 30_000);

  it('queues the request and marks the organisation as deleting, once', async () => {
    const org = await makeOrg('queue');
    expect((await asSupport('POST', `/admin/orgs/${org.id}/delete`, { reason: 'x' })).status).toBe(403);
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/delete`, { reason: 'x' })).status).toBe(404);
    const res = await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'churned' });
    const { approvalId } = (await res.json()) as { queued: boolean; approvalId: string };
    const entry = await getDb().query.adminApprovalQueue.findFirst({ where: eq(adminApprovalQueue.id, approvalId) });
    expect(entry).toMatchObject({
      requestedBy: 'first@admin-actions.test',
      actionType: 'org.delete',
      orgId: org.id,
      status: 'pending',
    });
    const row = await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) });
    expect(row?.deleting).toBe(true);
    expect((await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'again' })).status).toBe(409);
  });

  it('needs a second super admin to approve, then deletes the organisation', async () => {
    const org = await makeOrg('approve');
    const { approvalId } = (await (
      await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'churned' })
    ).json()) as {
      approvalId: string;
    };
    const list = (await (await asSuper('GET', '/admin/approval-queue?status=pending')).json()) as {
      entries: { id: string }[];
    };
    expect(list.entries.map((e) => e.id)).toContain(approvalId);
    expect((await asSupport('GET', '/admin/approval-queue')).status).toBe(403);

    expect((await asSuper('POST', `/admin/approval-queue/${approvalId}/approve`, { reason: 'ok' })).status).toBe(403);
    expect(
      (await call('POST', `/admin/approval-queue/${randomUUID()}/approve`, reviewer.token, { reason: 'ok' })).status,
    ).toBe(404);
    expect((await call('POST', `/admin/approval-queue/${approvalId}/approve`, reviewer.token, {})).status).toBe(400);
    const ok = await call('POST', `/admin/approval-queue/${approvalId}/approve`, reviewer.token, { reason: 'ok' });
    expect(await ok.json()).toEqual({ ok: true, status: 'approved' });
    expect(await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) })).toBeUndefined();
    expect(
      (await call('POST', `/admin/approval-queue/${approvalId}/approve`, reviewer.token, { reason: 'ok' })).status,
    ).toBe(409);
  });

  it('deletes an organisation that has data: members, spaces, partners, channels and announcements', async () => {
    const org = await makeOrg('withdata');
    const db = getDb();
    const userId = randomUUID();
    await db.insert(users).values({ id: userId, orgId: org.id, name: 'U', email: `d-${suffix}@admin-actions.test` });
    const [space] = await db
      .insert(spaces)
      .values({ orgId: org.id, name: 'S', createdBy: userId })
      .returning({ id: spaces.id });
    await db.insert(partners).values({ orgId: org.id, spaceId: space!.id, name: 'P' });
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.id, platform: 'telegram', name: 'bot' })
      .returning({ id: platformConnections.id });
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.id,
        platformConnectionId: conn!.id,
        platform: 'telegram',
        externalId: `d-${suffix}`,
        name: 'c',
      })
      .returning({ id: channels.id });
    const [ann] = await db
      .insert(announcements)
      .values({ orgId: org.id, spaceId: space!.id, title: 't', source: 's', createdBy: userId, status: 'sent' })
      .returning({ id: announcements.id });
    await db
      .insert(deliveryLog)
      .values({ announcementId: ann!.id, channelId: ch!.id, status: 'sent', sentAt: new Date() });

    const { approvalId } = (await (
      await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'churned' })
    ).json()) as {
      approvalId: string;
    };
    const res = await call('POST', `/admin/approval-queue/${approvalId}/approve`, reviewer.token, { reason: 'ok' });
    expect(res.status).toBe(200);
    expect(await db.query.orgs.findFirst({ where: eq(orgs.id, org.id) })).toBeUndefined();
    expect(await db.query.users.findFirst({ where: eq(users.id, userId) })).toBeUndefined();
    expect(await db.query.channels.findFirst({ where: eq(channels.id, ch!.id) })).toBeUndefined();
    expect(await db.query.announcements.findFirst({ where: eq(announcements.id, ann!.id) })).toBeUndefined();
    const entry = await db.query.adminApprovalQueue.findFirst({ where: eq(adminApprovalQueue.id, approvalId) });
    expect(entry?.status).toBe('approved');
  }, 120_000);

  it('does not let a sign-in without an email approve by sending another X-Admin-Email, and refuses a self-approval by a named admin', async () => {
    const org = await makeOrg('selfapprove');
    const { approvalId } = (await (await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'x' })).json()) as {
      approvalId: string;
    };
    const forged = await asSuper(
      'POST',
      `/admin/approval-queue/${approvalId}/approve`,
      { reason: 'ok' },
      'other@admin-actions.test',
    );
    expect(forged.status).toBe(403);
    expect(await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) })).toBeDefined();

    const requester = await signInAsSuperAdmin('requester');
    const own = (await (
      await call('POST', `/admin/orgs/${org.id}/delete`, requester.token, { reason: 'again' })
    ).json()) as { error?: string };
    expect(own.error).toMatch(/already queued/);
    const second = await makeOrg('selfapprove2');
    const queued = (await (
      await call('POST', `/admin/orgs/${second.id}/delete`, requester.token, { reason: 'x' })
    ).json()) as {
      approvalId: string;
    };
    expect(
      (await call('POST', `/admin/approval-queue/${queued.approvalId}/approve`, requester.token, { reason: 'ok' }))
        .status,
    ).toBe(403);
    expect(await getDb().query.orgs.findFirst({ where: eq(orgs.id, second.id) })).toBeDefined();
  });

  it('refuses to approve an expired request', async () => {
    const org = await makeOrg('expired');
    const { approvalId } = (await (await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'x' })).json()) as {
      approvalId: string;
    };
    await getDb()
      .update(adminApprovalQueue)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(adminApprovalQueue.id, approvalId));
    const res = await call('POST', `/admin/approval-queue/${approvalId}/approve`, reviewer.token, { reason: 'ok' });
    expect(res.status).toBe(410);
    expect(await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) })).toBeDefined();
  });

  it('rejects a request, clearing the deleting flag', async () => {
    const org = await makeOrg('reject');
    const { approvalId } = (await (await asSuper('POST', `/admin/orgs/${org.id}/delete`, { reason: 'x' })).json()) as {
      approvalId: string;
    };
    const res = await call('POST', `/admin/approval-queue/${approvalId}/reject`, reviewer.token, {
      reason: 'keep them',
    });
    expect(await res.json()).toEqual({ ok: true, status: 'rejected' });
    expect((await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) }))?.deleting).toBe(false);
    const entry = await getDb().query.adminApprovalQueue.findFirst({ where: eq(adminApprovalQueue.id, approvalId) });
    expect(entry).toMatchObject({
      status: 'rejected',
      reviewedBy: reviewer.address,
      reviewReason: 'keep them',
    });
    expect((await asSuper('POST', `/admin/approval-queue/${approvalId}/reject`, { reason: 'x' })).status).toBe(409);
    expect((await asSuper('POST', `/admin/approval-queue/${randomUUID()}/reject`, { reason: 'x' })).status).toBe(404);
  });
});

describe('impersonation', () => {
  it('starts a session as the owner by default, or as a named member, and ends it', async () => {
    const org = await makeOrg('imp');
    const db = getDb();
    const ownerId = randomUUID();
    const memberId = randomUUID();
    await db.insert(users).values([
      { id: memberId, orgId: org.id, name: 'Member', email: `m-${suffix}@admin-actions.test` },
      { id: ownerId, orgId: org.id, name: 'Owner', email: `o-${suffix}@admin-actions.test`, orgRole: 'org_owner' },
    ]);
    expect((await asSupport('POST', `/admin/orgs/${org.id}/impersonate`, { reason: 'x' })).status).toBe(403);
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/impersonate`, { reason: 'x' })).status).toBe(404);

    const owner = (await (
      await asSuper('POST', `/admin/orgs/${org.id}/impersonate`, { reason: 'support ticket' })
    ).json()) as {
      token: string;
      url: string;
    };
    expect(owner.url).toContain(`/impersonate?token=${owner.token}`);
    const session = await db.query.adminImpersonationSessions.findFirst({
      where: eq(adminImpersonationSessions.token, owner.token),
    });
    expect(session).toMatchObject({ targetUserId: ownerId, orgId: org.id, adminEmail: 'first@admin-actions.test' });

    const named = (await (
      await asSuper('POST', `/admin/orgs/${org.id}/impersonate`, { reason: 'x', userId: memberId })
    ).json()) as { token: string };
    expect(
      (
        await db.query.adminImpersonationSessions.findFirst({
          where: eq(adminImpersonationSessions.token, named.token),
        })
      )?.targetUserId,
    ).toBe(memberId);

    const other = await makeOrg('imp-other');
    expect(
      (await asSuper('POST', `/admin/orgs/${other.id}/impersonate`, { reason: 'x', userId: memberId })).status,
    ).toBe(404);
    expect((await asSuper('POST', `/admin/orgs/${other.id}/impersonate`, { reason: 'x' })).status).toBe(404);

    expect((await asSupport('DELETE', `/admin/impersonation/${owner.token}`)).status).toBe(403);
    expect((await asSuper('DELETE', `/admin/impersonation/${owner.token}`)).status).toBe(200);
    const ended = await db.query.adminImpersonationSessions.findFirst({
      where: eq(adminImpersonationSessions.token, owner.token),
    });
    expect(ended?.endedAt).toBeTruthy();
  });
});

describe('system settings', () => {
  it('lists settings and lets only a super admin change a known one, recording who', async () => {
    const list = (await (await asSupport('GET', '/admin/system-settings')).json()) as { settings: { key: string }[] };
    expect(list.settings.map((s) => s.key)).toContain(SETTING);
    expect((await asSupport('PATCH', `/admin/system-settings/${SETTING}`, { value: 'two' })).status).toBe(403);
    expect((await asSuper('PATCH', '/admin/system-settings/no_such_key', { value: 'x' })).status).toBe(404);
    expect((await asSuper('PATCH', `/admin/system-settings/${SETTING}`, { value: '' })).status).toBe(400);
    const res = await asSuper('PATCH', `/admin/system-settings/${SETTING}`, { value: 'two' });
    expect(await res.json()).toEqual({ ok: true, key: SETTING, value: 'two' });
    const row = await getDb().query.systemSettings.findFirst({ where: eq(systemSettings.key, SETTING) });
    expect(row).toMatchObject({ value: 'two', updatedBy: 'first@admin-actions.test' });
  });
});

describe('moderation', () => {
  it('lists recent suppression entries, flags a volume spike, and removes a suppression', async () => {
    const org = await makeOrg('mod');
    const db = getDb();
    const [entry] = await db
      .insert(blockList)
      .values({ orgId: org.id, identifier: `x-${suffix}@admin-actions.test`, platform: 'email', reason: 'bounce' })
      .returning({ id: blockList.id });
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.id, platform: 'telegram', name: 'bot' })
      .returning({ id: platformConnections.id });
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.id,
        platformConnectionId: conn!.id,
        platform: 'telegram',
        externalId: `m-${suffix}`,
        name: 'c',
      })
      .returning({ id: channels.id });
    const userId = randomUUID();
    await db.insert(users).values({ id: userId, orgId: org.id, name: 'U', email: `u-${suffix}@admin-actions.test` });
    const [space] = await db
      .insert(spaces)
      .values({ orgId: org.id, name: 'S', createdBy: userId })
      .returning({ id: spaces.id });
    const [ann] = await db
      .insert(announcements)
      .values({ orgId: org.id, spaceId: space!.id, title: 't', source: 's', createdBy: userId, status: 'sent' })
      .returning({ id: announcements.id });
    await db
      .insert(deliveryLog)
      .values({ announcementId: ann!.id, channelId: ch!.id, status: 'sent', sentAt: new Date() });

    const body = (await (await asSupport('GET', '/admin/moderation/signals')).json()) as {
      suppressionEvents: { id: string; orgId: string; reason: string }[];
      volumeFlags: { orgId: string; last24hDeliveries: number; anomaly: boolean }[];
    };
    expect(body.suppressionEvents.find((e) => e.id === entry!.id)).toMatchObject({ orgId: org.id, reason: 'bounce' });
    expect(body.volumeFlags.find((f) => f.orgId === org.id)).toMatchObject({ last24hDeliveries: 1, anomaly: true });

    expect((await asSupport('DELETE', `/admin/moderation/suppression/${entry!.id}`)).status).toBe(200);
    expect((await asSupport('DELETE', `/admin/moderation/suppression/${entry!.id}`)).status).toBe(404);
  });
});
