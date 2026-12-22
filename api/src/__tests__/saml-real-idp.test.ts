import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { inflateRawSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import * as samlify from 'samlify';
import { generate } from 'selfsigned';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const metadataFetch = vi.hoisted(() => vi.fn());
vi.mock('../lib/safe-fetch.js', async (orig) => ({
  ...(await orig<typeof import('../lib/safe-fetch.js')>()),
  fetchPublicHttpsText: metadataFetch,
}));

const { app } = await import('../app.js');
const { getDb } = await import('../database.js');
const { resetRefreshThrottle } = await import('../services/saml-certificate-refresh.js');
const { startTestSignIn } = await import('../services/saml-test-connection.js');
const { saveSsoConfig } = await import('../repositories/sso-configs.js');
const { baUser, baSession, users, orgs, spaces, spaceMembers, ssoConfigs } = await import('../db/index.js');

type IdpInstance = ReturnType<typeof samlify.IdentityProvider>;
type SpInstance = ReturnType<typeof samlify.ServiceProvider>;

samlify.setSchemaValidator({ validate: async () => 'skipped' });

const TS = Date.now();
const DOMAIN = `real-idp-${TS}.test`;
const EMAIL = `vitest-idp-${TS}@${DOMAIN}`;
const IDP_ENTITY = `https://idp-${TS}.example.test/metadata`;
let userId = '';
let orgId = '';
let idp: IdpInstance;
let sp: SpInstance;
let otherIdp: IdpInstance;
let realCert = '';

async function makeIdp(entityID: string) {
  const pems = await generate([{ name: 'commonName', value: 'test idp' }], { keySize: 2048, algorithm: 'sha256' });
  const provider = samlify.IdentityProvider({
    entityID,
    privateKey: pems.private,
    signingCert: pems.cert,
    singleSignOnService: [{ Binding: samlify.Constants.namespace.binding.redirect, Location: `${entityID}/sso` }],
    nameIDFormat: ['urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress'],
  });
  return { provider, cert: pems.cert };
}

function post(path: string, body: Record<string, string>, ip: string) {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-forwarded-for': ip },
      body: new URLSearchParams(body).toString(),
    }),
  );
}

/** What ChannelOps sends the provider when a person starts sign-in: the id of the request it made. */
async function startLogin(
  ip = `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
): Promise<string> {
  const res = await app.fetch(
    new Request(`http://localhost/api/auth/saml/login/${orgId}`, { headers: { 'x-forwarded-for': ip } }),
  );
  expect(res.status).toBe(302);
  const request = new URL(res.headers.get('location') ?? '').searchParams.get('SAMLRequest') ?? '';
  const xml = inflateRawSync(Buffer.from(request, 'base64')).toString('utf8');
  return /ID="([^"]+)"/.exec(xml)?.[1] ?? '';
}

async function signedReply(signer: IdpInstance, inResponseTo: string, email = EMAIL): Promise<string> {
  const lib = samlify.SamlLib;
  const acs = sp.entityMeta.getAssertionConsumerService('post') as string;
  const replace = (template: string) => {
    const id = `_${randomBytes(12).toString('hex')}`;
    const now = new Date();
    const later = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
    return {
      id,
      context: lib.replaceTagsByValue(template, {
        ID: id,
        AssertionID: `_${randomBytes(12).toString('hex')}`,
        Destination: acs,
        Audience: sp.entityMeta.getEntityID(),
        SubjectRecipient: acs,
        NameIDFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
        NameID: email,
        Issuer: IDP_ENTITY,
        IssueInstant: now.toISOString(),
        ConditionsNotBefore: new Date(now.getTime() - 60 * 1000).toISOString(),
        ConditionsNotOnOrAfter: later,
        SubjectConfirmationDataNotOnOrAfter: later,
        InResponseTo: inResponseTo,
        StatusCode: 'urn:oasis:names:tc:SAML:2.0:status:Success',
        AuthnStatement: '',
        AttributeStatement: '',
      }),
    };
  };
  const { context } = await signer.createLoginResponse(
    sp,
    { extract: { request: { id: inResponseTo } } },
    'post',
    { email },
    replace,
  );
  return context;
}

async function signedInAs(res: Response): Promise<string | undefined> {
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  if (!cookie.includes('session_token=')) return undefined;
  const session = await app.fetch(
    new Request('http://localhost/api/auth/get-session', {
      headers: { Cookie: cookie, 'x-forwarded-for': '10.9.1.9' },
    }),
  );
  return ((await session.json()) as { user?: { email: string } } | null)?.user?.email;
}

async function waitForAppUser(id: string) {
  for (let i = 0; i < 100; i++) {
    const row = await getDb().query.users.findFirst({ where: eq(users.id, id) });
    if (row) return row;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('app user was not created');
}

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.9.1.2' },
      body: JSON.stringify({ email: EMAIL, password: 'Test!Password1234', firstName: 'Ida', lastName: 'Provider' }),
    }),
  );
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  orgId = (await waitForAppUser(userId)).orgId as string;

  const real = await makeIdp(IDP_ENTITY);
  idp = real.provider;
  realCert = real.cert;
  otherIdp = (await makeIdp(IDP_ENTITY)).provider;
  await getDb()
    .insert(ssoConfigs)
    .values({
      orgId,
      idpEntityId: IDP_ENTITY,
      idpSsoUrl: `${IDP_ENTITY}/sso`,
      idpCertificate: real.cert,
      emailDomain: DOMAIN,
      emailDomainVerified: true,
    });
  const metadata = await app.fetch(new Request(`http://localhost/api/auth/saml/metadata/${orgId}`));
  sp = samlify.ServiceProvider({ metadata: await metadata.text() });
});

afterAll(async () => {
  const db = getDb();
  await db.delete(ssoConfigs).where(eq(ssoConfigs.orgId, orgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
  await db.delete(spaces).where(eq(spaces.orgId, orgId));
  await db.delete(users).where(eq(users.orgId, orgId));
  await db.delete(orgs).where(eq(orgs.id, orgId));
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

describe('SAML sign-in against a real identity provider implementation', () => {
  it('signs the person in when the provider answers a request ChannelOps made', async () => {
    const id = await startLogin();
    const res = await post(
      `/api/auth/saml/callback/${orgId}`,
      { SAMLResponse: await signedReply(idp, id) },
      '10.9.1.3',
    );
    expect(res.headers.get('location')).toContain('/dashboard');
    expect(await signedInAs(res)).toBe(EMAIL);
  });

  it('refuses a reply signed by another key', async () => {
    const id = await startLogin();
    const res = await post(
      `/api/auth/saml/callback/${orgId}`,
      { SAMLResponse: await signedReply(otherIdp, id) },
      '10.9.1.4',
    );
    expect(res.headers.get('location')).toContain('error=saml_invalid');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('refuses a reply changed after it was signed', async () => {
    const id = await startLogin();
    const xml = Buffer.from(await signedReply(idp, id), 'base64')
      .toString('utf8')
      .replace(EMAIL, `admin@${DOMAIN}`);
    const res = await post(
      `/api/auth/saml/callback/${orgId}`,
      { SAMLResponse: Buffer.from(xml).toString('base64') },
      '10.9.1.5',
    );
    expect(res.headers.get('location')).toContain('error=saml_invalid');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('accepts a reply once and refuses the same reply the second time', async () => {
    const id = await startLogin();
    const reply = await signedReply(idp, id);
    const first = await post(`/api/auth/saml/callback/${orgId}`, { SAMLResponse: reply }, '10.9.1.6');
    expect(first.headers.get('location')).toContain('/dashboard');
    const second = await post(`/api/auth/saml/callback/${orgId}`, { SAMLResponse: reply }, '10.9.1.7');
    expect(second.headers.get('location')).toContain('error=saml_invalid');
    expect(second.headers.get('set-cookie')).toBeNull();
  });

  it('refuses a correctly signed reply to a request ChannelOps never made', async () => {
    const res = await post(
      `/api/auth/saml/callback/${orgId}`,
      { SAMLResponse: await signedReply(idp, `_never-asked-${TS}`) },
      '10.9.1.8',
    );
    expect(res.headers.get('location')).toContain('error=saml_invalid');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('limits how often one address can start a sign-in', async () => {
    const start = () =>
      app.fetch(
        new Request(`http://localhost/api/auth/saml/login/${orgId}`, { headers: { 'x-forwarded-for': '10.9.7.7' } }),
      );
    let last = 302;
    for (let i = 0; i < 12; i++) last = (await start()).status;
    expect(last).toBe(429);
  });

  describe('when the provider changes its signing certificate', () => {
    beforeEach(() => resetRefreshThrottle());

    const metadataWith = (...certs: string[]) =>
      `<EntityDescriptor entityID="${IDP_ENTITY}"><IDPSSODescriptor>${certs
        .map(
          (c) =>
            `<KeyDescriptor use="signing"><X509Data><X509Certificate>${c.replace(/-----[A-Z ]+-----|\s+/g, '')}</X509Certificate></X509Data></KeyDescriptor>`,
        )
        .join('')}</IDPSSODescriptor></EntityDescriptor>`;

    async function setCertificates(certificate: string, metadataUrl: string | null) {
      await getDb()
        .update(ssoConfigs)
        .set({ idpCertificate: certificate, idpMetadataUrl: metadataUrl })
        .where(eq(ssoConfigs.orgId, orgId));
    }

    it('trusts the old and the new certificate while both are published', async () => {
      const next = await makeIdp(IDP_ENTITY);
      await setCertificates(`${realCert}\n${next.cert}`, null);
      for (const [signer, ip] of [
        [idp, '10.9.2.1'],
        [next.provider, '10.9.2.2'],
      ] as const) {
        const id = await startLogin();
        const res = await post(`/api/auth/saml/callback/${orgId}`, { SAMLResponse: await signedReply(signer, id) }, ip);
        expect(res.headers.get('location')).toContain('/dashboard');
      }
      await setCertificates(realCert, null);
    });

    it('reads the metadata again once when a reply fails the signature check, then accepts it', async () => {
      const next = await makeIdp(IDP_ENTITY);
      await setCertificates(realCert, `https://idp-${TS}.example.test/metadata.xml`);
      metadataFetch.mockResolvedValue(metadataWith(next.cert));
      const id = await startLogin();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(next.provider, id) },
        '10.9.2.3',
      );
      expect(res.headers.get('location')).toContain('/dashboard');
      expect(metadataFetch).toHaveBeenCalledTimes(1);
      const saved = await getDb().query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });
      expect(saved?.idpCertificate).toContain(next.cert.slice(40, 120));
      await setCertificates(realCert, null);
    });

    it('does not read it again for a key the provider does not publish, and refuses the reply', async () => {
      metadataFetch.mockReset();
      metadataFetch.mockResolvedValue(metadataWith(realCert));
      await setCertificates(realCert, `https://idp-${TS}.example.test/metadata.xml`);
      const id = await startLogin();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(otherIdp, id) },
        '10.9.2.4',
      );
      expect(res.headers.get('location')).toContain('error=saml_invalid');
      expect(metadataFetch).toHaveBeenCalledTimes(1);
      await setCertificates(realCert, null);
    });

    it('never reads metadata that was pasted in rather than given as an address', async () => {
      metadataFetch.mockReset();
      const id = await startLogin();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(otherIdp, id) },
        '10.9.2.5',
      );
      expect(res.headers.get('location')).toContain('error=saml_invalid');
      expect(metadataFetch).not.toHaveBeenCalled();
    });

    it('reads the metadata at most once a minute, however many bad replies arrive', async () => {
      metadataFetch.mockReset();
      metadataFetch.mockResolvedValue(metadataWith(realCert));
      await setCertificates(realCert, `https://idp-${TS}.example.test/metadata.xml`);
      for (const ip of ['10.9.3.1', '10.9.3.2', '10.9.3.3']) {
        const id = await startLogin();
        const res = await post(
          `/api/auth/saml/callback/${orgId}`,
          { SAMLResponse: await signedReply(otherIdp, id) },
          ip,
        );
        expect(res.headers.get('location')).toContain('error=saml_invalid');
      }
      expect(metadataFetch).toHaveBeenCalledTimes(1);
      await setCertificates(realCert, null);
    });
  });

  describe('a test sign-in from the setup page', () => {
    async function startTest(): Promise<string> {
      const config = await getDb().query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });
      const url = await startTestSignIn(getDb(), orgId, config!, userId);
      const request = new URL(url).searchParams.get('SAMLRequest') ?? '';
      return /ID="([^"]+)"/.exec(inflateRawSync(Buffer.from(request, 'base64')).toString('utf8'))?.[1] ?? '';
    }
    const testedAt = async () =>
      (await getDb().query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) }))?.ssoTestedAt ?? null;
    const clear = () => getDb().update(ssoConfigs).set({ ssoTestedAt: null }).where(eq(ssoConfigs.orgId, orgId));

    it('records a pass, signs nobody in, and sends the admin back to the security page', async () => {
      await clear();
      const id = await startTest();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(idp, id) },
        '10.9.4.1',
      );
      expect(res.headers.get('location')).toContain('/settings/security?sso=tested');
      expect(res.headers.get('set-cookie')).toBeNull();
      expect(await testedAt()).not.toBeNull();
    });

    it('fails, and records nothing, when the reply is signed by another key', async () => {
      await clear();
      const id = await startTest();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(otherIdp, id) },
        '10.9.4.2',
      );
      expect(res.headers.get('location')).toContain('/settings/security?sso=failed');
      expect(await testedAt()).toBeNull();
    });

    it('fails when the person is not at the company email domain', async () => {
      await clear();
      const id = await startTest();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(idp, id, `someone@elsewhere-${TS}.test`) },
        '10.9.4.3',
      );
      expect(res.headers.get('location')).toContain('/settings/security?sso=failed');
      expect(await testedAt()).toBeNull();
    });

    it('is used up by one reply: sending it again is not a test and is refused as a sign-in', async () => {
      await clear();
      const id = await startTest();
      const reply = await signedReply(idp, id);
      await post(`/api/auth/saml/callback/${orgId}`, { SAMLResponse: reply }, '10.9.4.4');
      const again = await post(`/api/auth/saml/callback/${orgId}`, { SAMLResponse: reply }, '10.9.4.5');
      expect(again.headers.get('location')).toContain('error=saml_invalid');
      expect(again.headers.get('set-cookie')).toBeNull();
    });

    it('is forgotten when the provider settings or the email domain are changed', async () => {
      await getDb().update(ssoConfigs).set({ ssoTestedAt: new Date() }).where(eq(ssoConfigs.orgId, orgId));
      await saveSsoConfig(getDb(), orgId, {
        idpMetadataUrl: undefined,
        idpMetadataXml: undefined,
        idpEntityId: IDP_ENTITY,
        idpSsoUrl: `${IDP_ENTITY}/sso`,
        idpCertificate: realCert,
        emailDomain: undefined,
      });
      expect(await testedAt()).toBeNull();
    });

    it('does not turn an ordinary sign-in into a test', async () => {
      await clear();
      const id = await startLogin();
      const res = await post(
        `/api/auth/saml/callback/${orgId}`,
        { SAMLResponse: await signedReply(idp, id) },
        '10.9.4.6',
      );
      expect(res.headers.get('location')).toContain('/dashboard');
      expect(await testedAt()).toBeNull();
    });
  });
});
