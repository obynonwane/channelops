/** When an organisation requires two-factor, members who sign in with a password and have none are stopped. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { baAccount, baTwoFactor, baUser, orgs } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

let org: TestOrg;
let member: TestMember;

const setRequired = (mfaRequired: boolean) => getDb().update(orgs).set({ mfaRequired }).where(eq(orgs.id, org.orgId));
const setEnabled = (userId: string, twoFactorEnabled: boolean) =>
  getDb().update(baUser).set({ twoFactorEnabled }).where(eq(baUser.id, userId));

beforeAll(async () => {
  org = await signUpTestOrg('twofactor');
  member = await addTestMember(org, 'twofactormember', 'space_operator');
}, 90_000);

afterAll(async () => {
  await getDb().delete(baTwoFactor).where(eq(baTwoFactor.userId, member.userId));
  await member.remove();
  await removeTestOrg(org);
}, 60_000);

beforeEach(async () => {
  await setRequired(false);
  await setEnabled(member.userId, false);
  await setEnabled(org.userId, true);
});

describe('when the organisation requires two-factor', () => {
  it('stops a password member without two-factor on every route but the open ones', async () => {
    await setRequired(true);
    const res = await member.call('GET', '/api/announcements');
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'two_factor_setup_required' });
    expect((await member.call('GET', '/api/me')).status).toBe(200);
  });

  it('tells the web app through /api/me that setup is needed', async () => {
    await setRequired(true);
    expect(await (await member.call('GET', '/api/me')).json()).toMatchObject({ twoFactorSetupRequired: true });
  });

  it('lets a member who has two-factor through', async () => {
    await setRequired(true);
    await setEnabled(member.userId, true);
    expect((await member.call('GET', '/api/announcements')).status).toBe(200);
    expect(await (await member.call('GET', '/api/me')).json()).toMatchObject({ twoFactorSetupRequired: false });
  });

  it('lets a member who has no password account through, because the sign-in provider decides', async () => {
    await setRequired(true);
    const rows = await getDb().select().from(baAccount).where(eq(baAccount.userId, member.userId));
    await getDb()
      .delete(baAccount)
      .where(and(eq(baAccount.userId, member.userId), eq(baAccount.providerId, 'credential')));
    try {
      expect((await member.call('GET', '/api/announcements')).status).toBe(200);
    } finally {
      for (const r of rows) await getDb().insert(baAccount).values(r).onConflictDoNothing();
    }
  });

  it('does not stop anyone when the organisation does not require it', async () => {
    expect((await member.call('GET', '/api/announcements')).status).toBe(200);
  });

  it('stops an owner without two-factor too', async () => {
    await setRequired(true);
    await setEnabled(org.userId, false);
    expect((await org.call('GET', '/api/announcements')).status).toBe(403);
  });
});

describe('switching the requirement on and turning two-factor off', () => {
  it('refuses to switch the requirement on for an owner who has no two-factor yet', async () => {
    await setEnabled(org.userId, false);
    const res = await org.call('PATCH', '/api/security/mfa-enforcement', { mfaRequired: true });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Set up your own two-factor sign-in first.' });
  });

  it('switches the requirement on for an owner who has it', async () => {
    const res = await org.call('PATCH', '/api/security/mfa-enforcement', { mfaRequired: true });
    expect(res.status).toBe(200);
  });

  it('refuses to turn two-factor off while the organisation requires it', async () => {
    await setRequired(true);
    await setEnabled(member.userId, true);
    const res = await member.call('POST', '/api/auth/two-factor/disable', { password: 'Test!Password1234' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ message: 'Your organisation requires two-factor sign-in.' });
  });

  it('leaves the requirement switch reachable for an owner who is stopped, so it can be switched off', async () => {
    await setRequired(true);
    await setEnabled(org.userId, false);
    expect((await org.call('GET', '/api/security/mfa-enforcement')).status).toBe(200);
    expect((await org.call('PATCH', '/api/security/mfa-enforcement', { mfaRequired: false })).status).toBe(200);
  });

  it('answers a backup-code request without two-factor in plain words', async () => {
    const res = await member.call('POST', '/api/security/backup-codes/generate');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Turn on two-factor sign-in first.' });
  });
});
