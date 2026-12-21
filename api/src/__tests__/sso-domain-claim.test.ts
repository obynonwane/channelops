/**
 * An organisation may use an email domain for SAML sign-in only after proving, with a DNS record, that it owns it.
 * Requires a live DATABASE_URL; the throwaway organisations are erased with purgeOrgAndAllData.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, ssoConfigs } from '../db/index.js';
import { purgeOrgAndAllData } from '../repositories/admin/org-purge.js';
import { saveSsoConfig } from '../repositories/sso-configs.js';
import { eq } from 'drizzle-orm';

const resolveTxt = vi.hoisted(() => vi.fn());
vi.mock('node:dns/promises', async (importOriginal) => ({ ...(await importOriginal<object>()), resolveTxt }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const suffix = Date.now();
const DOMAIN = `claim-${suffix}.example.com`;
let cookie = '';
let userId = '';
let orgId = '';
let rivalOrgId = '';

const call = (method: string, path: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
const discover = (email: string) => app.fetch(new Request(`http://localhost/api/auth/saml/discover?email=${email}`));
const idp = {
  idpEntityId: 'https://idp.example.com/e',
  idpSsoUrl: 'https://idp.example.com/sso',
  idpCertificate: 'CERT',
};
const noValues = { idpMetadataUrl: undefined, idpMetadataXml: undefined };

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `vitest-sso-${suffix}@example.com`,
        password: 'Test!Password1234',
        name: 'Sso Owner',
      }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  cookie = `better-auth.session_token=${(res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? ''}`;
  const db = getDb();
  orgId = (await db.query.users.findFirst({ where: eq(users.id, userId) }))!.orgId!;
  await db.update(orgs).set({ plan: 'enterprise' }).where(eq(orgs.id, orgId));
  const [rival] = await db
    .insert(orgs)
    .values({ name: `Rival ${suffix}`, slug: `sso-rival-${suffix}` })
    .returning({ id: orgs.id });
  rivalOrgId = rival!.id;
}, 60_000);

afterAll(async () => {
  const db = getDb();
  if (rivalOrgId) await purgeOrgAndAllData(db, rivalOrgId);
  if (orgId) await purgeOrgAndAllData(db, orgId);
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
}, 120_000);

describe('claiming an email domain for SAML', () => {
  it('saves the claim unverified, tells the admin which DNS record proves it, and does not route sign-ins yet', async () => {
    const res = await call('PUT', '/api/security/sso', { ...idp, emailDomain: DOMAIN });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { domainVerification: unknown }).domainVerification).toEqual({
      domain: DOMAIN,
      host: `_channelops.${DOMAIN}`,
      value: `channelops-verify-sso=${orgId}`,
      verified: false,
    });
    const config = ((await (await call('GET', '/api/security/sso')).json()) as { config: Record<string, unknown> })
      .config;
    expect(config).toMatchObject({ emailDomain: DOMAIN, emailDomainVerified: false });
    expect(config['domainVerification']).toEqual({
      domain: DOMAIN,
      host: `_channelops.${DOMAIN}`,
      value: `channelops-verify-sso=${orgId}`,
      verified: false,
    });
    expect((await discover(`someone@${DOMAIN}`)).status).toBe(404);
  });

  it('verifies the claim only when the DNS record is there, and then routes sign-ins', async () => {
    resolveTxt.mockResolvedValueOnce([['channelops-verify-sso=some-other-org']]);
    const missing = await call('POST', '/api/security/sso/verify-domain');
    expect(((await missing.json()) as { verified: boolean }).verified).toBe(false);
    expect((await discover(`someone@${DOMAIN}`)).status).toBe(404);

    resolveTxt.mockRejectedValueOnce(Object.assign(new Error('nxdomain'), { code: 'ENOTFOUND' }));
    expect(
      ((await (await call('POST', '/api/security/sso/verify-domain')).json()) as { verified: boolean }).verified,
    ).toBe(false);

    resolveTxt.mockResolvedValueOnce([['unrelated'], [`channelops-verify-sso=${orgId}`]]);
    const ok = await call('POST', '/api/security/sso/verify-domain');
    expect(((await ok.json()) as { verified: boolean }).verified).toBe(true);
    expect(resolveTxt).toHaveBeenLastCalledWith(`_channelops.${DOMAIN}`);
    const found = await discover(`someone@${DOMAIN}`);
    expect(found.status).toBe(200);
    expect(((await found.json()) as { orgId: string }).orgId).toBe(orgId);
  });

  it('refuses a second organisation that tries to claim a verified domain, and leaves the first claim in place', async () => {
    await expect(saveSsoConfig(getDb(), rivalOrgId, { ...idp, ...noValues, emailDomain: DOMAIN })).rejects.toThrow(
      /already verified/,
    );
    const kept = await getDb().query.ssoConfigs.findFirst({ where: eq(ssoConfigs.emailDomain, DOMAIN) });
    expect(kept?.orgId).toBe(orgId);
  });

  it('puts the domain back to unverified when it is changed', async () => {
    const other = `moved-${suffix}.example.com`;
    await call('PUT', '/api/security/sso', { ...idp, emailDomain: other });
    const config = ((await (await call('GET', '/api/security/sso')).json()) as { config: Record<string, unknown> })
      .config;
    expect(config).toMatchObject({ emailDomain: other, emailDomainVerified: false });
    expect((await discover(`someone@${other}`)).status).toBe(404);
  });

  it('lets the real owner take a domain that someone else only claimed without proof', async () => {
    const contested = `contested-${suffix}.example.com`;
    await saveSsoConfig(getDb(), rivalOrgId, { ...idp, ...noValues, emailDomain: contested });
    const res = await call('PUT', '/api/security/sso', { ...idp, emailDomain: contested });
    expect(res.status).toBe(200);
    const rival = await getDb().query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, rivalOrgId) });
    expect(rival?.emailDomain).toBeNull();
    const mine = await getDb().query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });
    expect(mine?.emailDomain).toBe(contested);
  });

  it('answers 409 through the API when the domain belongs to another verified organisation', async () => {
    const taken = `taken-${suffix}.example.com`;
    await getDb()
      .insert(ssoConfigs)
      .values({ orgId: rivalOrgId, emailDomain: taken, emailDomainVerified: true })
      .onConflictDoUpdate({
        target: ssoConfigs.orgId,
        set: { emailDomain: taken, emailDomainVerified: true },
      });
    const res = await call('PUT', '/api/security/sso', { ...idp, emailDomain: taken });
    expect(res.status).toBe(409);
  });
});
