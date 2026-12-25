/**
 * Admin panel: organisations, suspension, trials, plan configs, user search and analytics.
 * Requires a live DATABASE_URL. Test organisations use the slug prefix `admin-orgs-test-`.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { orgs, users, trialEvents, adminAuditLog } from '../db/index.js';
import { and, eq, inArray, like } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const suffix = Date.now();
const orgIds: string[] = [];

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const asSuper = (method: string, path: string, body?: unknown) => call(method, path, SUPER, body);
const asSupport = (method: string, path: string, body?: unknown) => call(method, path, SUPPORT, body);

async function makeOrg(name: string, over: Partial<typeof orgs.$inferInsert> = {}) {
  const [row] = await getDb()
    .insert(orgs)
    .values({ name: `${name} ${suffix}`, slug: `admin-orgs-test-${name}-${suffix}`, ...over })
    .returning();
  orgIds.push(row!.id);
  return row!;
}

beforeAll(() => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  if (orgIds.length) {
    await db.delete(adminAuditLog).where(inArray(adminAuditLog.targetId, orgIds));
    await db.delete(trialEvents).where(inArray(trialEvents.orgId, orgIds));
    await db.delete(users).where(inArray(users.orgId, orgIds));
    await db.delete(orgs).where(inArray(orgs.id, orgIds));
  }
  await db.delete(orgs).where(like(orgs.slug, 'admin-orgs-test-%'));
});

describe('organisations', () => {
  it('lists organisations, filters by name, and shows one with its member count and members', async () => {
    const org = await makeOrg('listed');
    await getDb()
      .insert(users)
      .values({ id: randomUUID(), orgId: org.id, name: 'Member', email: `member-${suffix}@admin-orgs.test` });
    const search = (await (await asSupport('GET', `/admin/orgs?search=listed ${suffix}`)).json()) as {
      orgs: { id: string }[];
      adminRole: string;
    };
    expect(search.orgs.map((o) => o.id)).toEqual([org.id]);
    expect(search.adminRole).toBe('admin');

    const one = (await (await asSupport('GET', `/admin/orgs/${org.id}`)).json()) as {
      org: { id: string };
      memberCount: number;
    };
    expect(one.org.id).toBe(org.id);
    expect(one.memberCount).toBe(1);
    const members = (await (await asSupport('GET', `/admin/orgs/${org.id}/members`)).json()) as {
      members: { email: string }[];
    };
    expect(members.members.map((m) => m.email)).toEqual([`member-${suffix}@admin-orgs.test`]);
    expect((await asSupport('GET', `/admin/orgs/${randomUUID()}`)).status).toBe(404);
  });

  it('lets support change the plan but only a super admin change limits, and records the change', async () => {
    const org = await makeOrg('patch');
    const plan = await asSupport('PATCH', `/admin/orgs/${org.id}`, { plan: 'seat', reason: 'upgrade' });
    expect(((await plan.json()) as { org: { plan: string } }).org.plan).toBe('seat');
    expect((await asSupport('PATCH', `/admin/orgs/${org.id}`, { planOverrideSeats: 99 })).status).toBe(403);
    expect((await asSupport('PATCH', `/admin/orgs/${org.id}`, { emergencyStopActive: true })).status).toBe(403);
    const limits = await asSuper('PATCH', `/admin/orgs/${org.id}`, {
      planOverrideSeats: 99,
      emergencyStopActive: true,
    });
    expect(
      ((await limits.json()) as { org: { planOverrideSeats: number; emergencyStopActive: boolean } }).org,
    ).toMatchObject({
      planOverrideSeats: 99,
      emergencyStopActive: true,
    });
    expect((await asSuper('PATCH', `/admin/orgs/${org.id}`, {})).status).toBe(400);
    expect((await asSuper('PATCH', `/admin/orgs/${randomUUID()}`, { plan: 'seat' })).status).toBe(404);
    const audit = (await (await asSupport('GET', `/admin/audit-log?targetId=${org.id}&action=org.update`)).json()) as {
      entries: { beforeState: { plan: string }; afterState: { plan: string }; reason: string | null }[];
    };
    const planChange = audit.entries.find((e) => e.afterState.plan === 'seat');
    expect(planChange).toMatchObject({ beforeState: { plan: 'trial' }, reason: 'upgrade' });
  });

  it('offers only the trial and seat plans', async () => {
    const org = await makeOrg('only-seats');
    expect((await asSuper('PATCH', `/admin/orgs/${org.id}`, { plan: 'enterprise' })).status).toBe(400);
    expect((await asSuper('PATCH', `/admin/orgs/${org.id}`, { plan: 'trial' })).status).toBe(200);
  });

  it('suspends with a reason, refuses a second suspension, and lifts it', async () => {
    const org = await makeOrg('suspend');
    expect((await asSupport('POST', `/admin/orgs/${org.id}/suspend`, { reason: 'abuse' })).status).toBe(403);
    expect((await asSuper('POST', `/admin/orgs/${org.id}/suspend`, {})).status).toBe(400);
    const res = await asSuper('POST', `/admin/orgs/${org.id}/suspend`, { reason: 'abuse' });
    expect(((await res.json()) as { org: Record<string, unknown> }).org).toMatchObject({
      suspendedReason: 'abuse',
      emergencyStopActive: true,
    });
    expect((await asSuper('POST', `/admin/orgs/${org.id}/suspend`, { reason: 'again' })).status).toBe(409);
    expect((await asSupport('DELETE', `/admin/orgs/${org.id}/suspend`)).status).toBe(403);
    const lifted = await asSuper('DELETE', `/admin/orgs/${org.id}/suspend`);
    expect(((await lifted.json()) as { org: Record<string, unknown> }).org).toMatchObject({
      suspendedAt: null,
      suspendedReason: null,
      emergencyStopActive: false,
    });
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/suspend`, { reason: 'x' })).status).toBe(404);
    expect((await asSuper('DELETE', `/admin/orgs/${randomUUID()}/suspend`)).status).toBe(404);
  });
});

describe('trials', () => {
  it('extends from the later of now and the current end, and records a trial event', async () => {
    const end = new Date(Date.now() + 5 * 86_400_000);
    const org = await makeOrg('extend', { trialEndsAt: end });
    const res = await asSupport('POST', `/admin/orgs/${org.id}/trial/extend`, { days: 10, reason: 'sales call' });
    const body = (await res.json()) as { newTrialEnd: string; org: { plan: string } };
    expect(new Date(body.newTrialEnd).getTime()).toBe(end.getTime() + 10 * 86_400_000);
    expect(body.org.plan).toBe('trial');
    expect((await asSupport('POST', `/admin/orgs/${org.id}/trial/extend`, { days: 0, reason: 'x' })).status).toBe(400);
    expect((await asSupport('POST', `/admin/orgs/${randomUUID()}/trial/extend`, { days: 1, reason: 'x' })).status).toBe(
      404,
    );

    const trial = (await (await asSupport('GET', `/admin/orgs/${org.id}/trial`)).json()) as {
      org: { id: string };
      events: { eventType: string; daysAdded: number; actorRole: string; reason: string }[];
      daysRemaining: number;
    };
    expect(trial.events).toEqual([
      expect.objectContaining({ eventType: 'extended', daysAdded: 10, actorRole: 'admin', reason: 'sales call' }),
    ]);
    expect(trial.daysRemaining).toBe(15);
    expect((await asSupport('GET', `/admin/orgs/${randomUUID()}/trial`)).status).toBe(404);
  });

  it('keeps a paying organisation on the seat plan when its trial is extended', async () => {
    const org = await makeOrg('extend-seat', { plan: 'seat' });
    const res = await asSupport('POST', `/admin/orgs/${org.id}/trial/extend`, { days: 5, reason: 'goodwill' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { org: { plan: string } }).org.plan).toBe('seat');
    const saved = await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) });
    expect(saved?.plan).toBe('seat');
  });

  it('keeps an organisation on an older paid plan when its trial is extended', async () => {
    const org = await makeOrg('extend-growth', { plan: 'growth' });
    await asSupport('POST', `/admin/orgs/${org.id}/trial/extend`, { days: 5, reason: 'goodwill' });
    const saved = await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) });
    expect(saved?.plan).toBe('growth');
  });

  it('lets only a super admin reset a trial, putting the organisation back on the trial plan', async () => {
    const org = await makeOrg('reset', { plan: 'pro' });
    expect((await asSupport('POST', `/admin/orgs/${org.id}/trial/reset`, { reason: 'x' })).status).toBe(403);
    const res = await asSuper('POST', `/admin/orgs/${org.id}/trial/reset`, { days: 7, reason: 'restart' });
    expect(((await res.json()) as { org: { plan: string } }).org.plan).toBe('trial');
    const events = await getDb().query.trialEvents.findMany({ where: eq(trialEvents.orgId, org.id) });
    expect(events).toEqual([expect.objectContaining({ eventType: 'reset', daysAdded: 7, actorRole: 'superadmin' })]);
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/trial/reset`, { reason: 'x' })).status).toBe(404);
  });

  it('keeps a paying organisation on its plan when its trial is reset', async () => {
    const org = await makeOrg('reset-seat', { plan: 'seat' });
    const res = await asSuper('POST', `/admin/orgs/${org.id}/trial/reset`, { days: 7, reason: 'restart' });
    expect(res.status).toBe(200);
    const saved = await getDb().query.orgs.findFirst({ where: eq(orgs.id, org.id) });
    expect(saved?.plan).toBe('seat');
    expect(saved?.trialEndsAt && saved.trialEndsAt.getTime() > Date.now() + 6 * 86_400_000).toBe(true);
    const audit = await getDb().query.adminAuditLog.findFirst({
      where: and(eq(adminAuditLog.targetId, org.id), eq(adminAuditLog.action, 'trial.reset')),
    });
    expect((audit?.afterState as { plan: string }).plan).toBe('seat');
  });

  it('pauses and resumes a trial, refusing a repeat of either', async () => {
    const org = await makeOrg('pause');
    expect((await asSupport('POST', `/admin/orgs/${org.id}/trial/pause`, { reason: 'x' })).status).toBe(403);
    expect((await asSuper('POST', `/admin/orgs/${org.id}/trial/resume`)).status).toBe(409);
    const paused = await asSuper('POST', `/admin/orgs/${org.id}/trial/pause`, { reason: 'holiday' });
    expect(((await paused.json()) as { org: { trialPausedReason: string } }).org.trialPausedReason).toBe('holiday');
    expect((await asSuper('POST', `/admin/orgs/${org.id}/trial/pause`, { reason: 'again' })).status).toBe(409);
    const resumed = await asSuper('POST', `/admin/orgs/${org.id}/trial/resume`);
    expect(((await resumed.json()) as { org: { trialPausedAt: null } }).org.trialPausedAt).toBeNull();
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/trial/pause`, { reason: 'x' })).status).toBe(404);
    expect((await asSuper('POST', `/admin/orgs/${randomUUID()}/trial/resume`)).status).toBe(404);
  });
});

describe('users and analytics', () => {
  it('finds a user by exact email and returns the newest users otherwise', async () => {
    const org = await makeOrg('users');
    const email = `find-${suffix}@admin-orgs.test`;
    await getDb().insert(users).values({ id: randomUUID(), orgId: org.id, name: 'Findable', email });
    const found = (await (await asSupport('GET', `/admin/users?email=${encodeURIComponent(email)}`)).json()) as {
      users: { email: string; orgId: string }[];
    };
    expect(found.users).toEqual([expect.objectContaining({ email, orgId: org.id })]);
    const recent = (await (await asSupport('GET', '/admin/users')).json()) as { users: unknown[] };
    expect(recent.users.length).toBeGreaterThan(0);
    expect(recent.users.length).toBeLessThanOrEqual(100);
  });

  it('reports organisation and user totals, plan counts and recent activity', async () => {
    await makeOrg('analytics', { suspendedAt: new Date() });
    const body = (await (await asSupport('GET', '/admin/analytics')).json()) as {
      orgs: {
        total: number;
        paid: number;
        trial: number;
        suspended: number;
        byPlan: { plan: string; count: number }[];
      };
      users: { total: number };
      recentOrgs: unknown[];
      recentTrialActivity: unknown[];
    };
    expect(body.orgs.total).toBeGreaterThanOrEqual(1);
    expect(body.orgs.paid + body.orgs.trial).toBe(body.orgs.total);
    expect(body.orgs.suspended).toBeGreaterThanOrEqual(1);
    expect(body.orgs.byPlan.reduce((n, p) => n + p.count, 0)).toBe(body.orgs.total);
    expect(typeof body.users.total).toBe('number');
    expect(body.recentOrgs.length).toBeLessThanOrEqual(5);
    expect(body.recentTrialActivity.length).toBeLessThanOrEqual(10);
  });
});
