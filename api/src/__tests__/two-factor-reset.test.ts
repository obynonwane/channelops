/** An Org Owner or Org Admin can reset a member who lost their device. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { auditLog, baSession, baTwoFactor, baUser, users } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let member: TestMember;
let viewer: TestMember;
let admin: TestMember;

async function giveTwoFactor(userId: string) {
  const db = getDb();
  await db.update(baUser).set({ twoFactorEnabled: true }).where(eq(baUser.id, userId));
  await db
    .insert(baTwoFactor)
    .values({ id: `tf-${userId}`, secret: 'x', backupCodes: 'y', userId })
    .onConflictDoNothing();
}

beforeAll(async () => {
  org = await signUpTestOrg('tfreset');
  other = await signUpTestOrg('tfresetother');
  member = await addTestMember(org, 'tfresetmember', 'space_operator');
  viewer = await addTestMember(org, 'tfresetviewer', 'space_viewer');
  admin = await addTestMember(org, 'tfresetadmin', 'space_viewer');
  await getDb().update(users).set({ orgRole: 'org_admin' }).where(eq(users.id, admin.userId));
}, 120_000);

afterAll(async () => {
  const db = getDb();
  await db.delete(auditLog).where(eq(auditLog.orgId, org.orgId));
  for (const id of [member.userId, viewer.userId]) await db.delete(baTwoFactor).where(eq(baTwoFactor.userId, id));
  await member.remove();
  await viewer.remove();
  await admin.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('POST /api/team/members/:userId/two-factor/reset', () => {
  it('turns two-factor off, deletes the secret, ends their sessions and writes the audit log', async () => {
    await giveTwoFactor(member.userId);
    const res = await org.call('POST', `/api/team/members/${member.userId}/two-factor/reset`);
    expect(res.status).toBe(200);
    const db = getDb();
    expect((await db.query.baUser.findFirst({ where: eq(baUser.id, member.userId) }))?.twoFactorEnabled).toBe(false);
    expect(await db.select().from(baTwoFactor).where(eq(baTwoFactor.userId, member.userId))).toHaveLength(0);
    expect(await db.select().from(baSession).where(eq(baSession.userId, member.userId))).toHaveLength(0);
    const log = await db.select().from(auditLog).where(eq(auditLog.targetId, member.userId));
    expect(log.map((l) => l.action)).toContain('two_factor.reset');
  });

  it('refuses a member who is not an owner or admin', async () => {
    const res = await viewer.call('POST', `/api/team/members/${member.userId}/two-factor/reset`);
    expect(res.status).toBe(403);
  });

  it('lets an admin reset a member but not the owner', async () => {
    await giveTwoFactor(org.userId);
    expect((await admin.call('POST', `/api/team/members/${org.userId}/two-factor/reset`)).status).toBe(403);
    expect((await getDb().query.baUser.findFirst({ where: eq(baUser.id, org.userId) }))?.twoFactorEnabled).toBe(true);
    await giveTwoFactor(member.userId);
    expect((await admin.call('POST', `/api/team/members/${member.userId}/two-factor/reset`)).status).toBe(200);
  });

  it('refuses a reset of yourself', async () => {
    const res = await org.call('POST', `/api/team/members/${org.userId}/two-factor/reset`);
    expect(res.status).toBe(403);
  });

  it('does not reach a person in another organisation', async () => {
    await giveTwoFactor(other.userId);
    const res = await org.call('POST', `/api/team/members/${other.userId}/two-factor/reset`);
    expect(res.status).toBe(404);
    expect((await getDb().query.baUser.findFirst({ where: eq(baUser.id, other.userId) }))?.twoFactorEnabled).toBe(true);
  });
});
