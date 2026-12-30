import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { adminAuditLog, emailBounces, emailDailySends, emailDeliverabilityAlerts, orgs } from '../db/index.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const SUPER = adminSessionToken('superadmin');
const SUPPORT = adminSessionToken('admin');
const ACTOR = 'ops@deliverability.test';
const MISSING_ORG = '3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a09';
const db = getDb();

const call = (method: string, path: string, key: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Admin-Email': ACTOR },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );

type Overview = {
  openAlertCount: number;
  organisationCount: number;
  organisations: {
    orgId: string;
    sends: number;
    bounceRate: number;
    complaintRate: number;
    pausedAt: string | null;
    openAlerts: { level: string; kind: string }[];
  }[];
};
const overview = async (key = SUPPORT) => (await (await call('GET', '/admin/deliverability', key)).json()) as Overview;
const row = (o: Overview, id: string) => o.organisations.find((r) => r.orgId === id);

let one: TestOrg;
let two: TestOrg;

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  one = await signUpTestOrg('deliv-one');
  two = await signUpTestOrg('deliv-two');
  const day = new Date().toISOString().slice(0, 10);
  await db.insert(emailDailySends).values([
    { orgId: one.orgId, domain: 'one.example', day, sent: 400 },
    { orgId: two.orgId, domain: 'two.example', day, sent: 100 },
  ]);
  await db
    .insert(emailBounces)
    .values([
      ...Array.from({ length: 8 }, () => ({ orgId: one.orgId, email: 'a@one.test', bounceType: 'hard' })),
      { orgId: one.orgId, email: 'b@one.test', bounceType: 'soft' },
      { orgId: one.orgId, email: 'c@one.test', bounceType: 'complaint' },
    ]);
  await db.insert(emailDeliverabilityAlerts).values({
    orgId: one.orgId,
    level: 'pause',
    kind: 'bounce',
    rate: '2',
    sends: 400,
    windowStart: new Date(),
  });
});

afterAll(async () => {
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorEmail, ACTOR));
  await removeTestOrg(one);
  await removeTestOrg(two);
  vi.unstubAllEnvs();
});

describe('overview size', () => {
  it('lists at most 200 organisations and says how many there are', async () => {
    const o = await overview();
    expect(o.organisations.length).toBeLessThanOrEqual(200);
    expect(o.organisationCount).toBeGreaterThanOrEqual(o.organisations.length);
  });
});

describe('the deliverability overview', () => {
  it('shows sends, rates and open alerts for each organisation that sent, and counts only hard bounces and complaints', async () => {
    const o = await overview();
    expect(row(o, one.orgId)).toMatchObject({
      sends: 400,
      bounceRate: 2,
      complaintRate: 0.25,
      openAlerts: [{ level: 'pause', kind: 'bounce' }],
    });
    expect(o.openAlertCount).toBeGreaterThanOrEqual(1);
  });

  it('keeps one organisation apart from another', async () => {
    expect(row(await overview(), two.orgId)).toMatchObject({ sends: 100, bounceRate: 0, openAlerts: [] });
  });

  it('is open to any staff login and to nobody else', async () => {
    expect((await call('GET', '/admin/deliverability', SUPER)).status).toBe(200);
    expect((await call('GET', '/admin/deliverability', 'nope')).status).toBe(401);
  });
});

describe('pausing and resuming an organisation by hand', () => {
  it('pauses with a reason, shows it, audits it, and leaves the other organisation alone', async () => {
    const res = await call('POST', `/admin/orgs/${one.orgId}/email-pause`, SUPPORT, { reason: 'spam complaint' });
    expect(res.status).toBe(200);
    const o = await overview();
    expect(row(o, one.orgId)?.pausedAt).not.toBeNull();
    expect(row(o, two.orgId)?.pausedAt).toBeNull();
    const org = await db.query.orgs.findFirst({ where: eq(orgs.id, one.orgId) });
    expect(org?.emailPausedReason).toBe('Paused by staff: spam complaint');
    const audit = (await db.select().from(adminAuditLog).where(eq(adminAuditLog.targetId, one.orgId))).filter(
      (a) => a.action === 'email_pause.pause',
    );
    expect(audit[0]?.reason).toBe('spam complaint');
  });

  it('resumes, keeps the open alert until the rate recovers, and audits it', async () => {
    const res = await call('POST', `/admin/orgs/${one.orgId}/email-resume`, SUPER, { reason: 'fixed the list' });
    expect(res.status).toBe(200);
    const after = row(await overview(), one.orgId);
    expect(after?.pausedAt).toBeNull();
    expect(after?.openAlerts).toEqual([{ level: 'pause', kind: 'bounce', rate: 2 }]);
    const audit = (await db.select().from(adminAuditLog).where(eq(adminAuditLog.targetId, one.orgId))).filter(
      (a) => a.action === 'email_pause.resume',
    );
    expect(audit).toHaveLength(1);
  });

  it.each([
    [`/admin/orgs/${MISSING_ORG}/email-pause`, { reason: 'x' }, 404],
    ['/admin/orgs/not-an-id/email-pause', { reason: 'x' }, 404],
    [`/admin/orgs/${'3f0c1a52-6b1e-4c53-9d57-0a0a0a0a0a01'}/email-pause`, {}, 400],
  ])('answers %s with %j as %i', async (path, body, status) => {
    expect((await call('POST', path, SUPER, body)).status).toBe(status);
  });
});
