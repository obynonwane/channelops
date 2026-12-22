/**
 * SAML 2.0 Service Provider endpoints.
 *
 * GET  /api/auth/saml/login/:orgId      — initiate login (redirect to IdP)
 * POST /api/auth/saml/callback/:orgId   — receive assertion, create BA session
 * GET  /api/auth/saml/metadata/:orgId   — SP metadata XML (public)
 */

import { createHmac } from 'node:crypto';
import { Hono } from 'hono';
import type { Profile } from '@node-saml/node-saml';
import { getDb } from '../database.js';
import { createAuthSession, createAuthUser } from '../repositories/auth-accounts.js';
import { findSsoConfigByEmailDomainAcrossOrgs, getSsoConfig, type SsoConfigRow } from '../repositories/sso-configs.js';
import { startSeatAllowance } from '../services/allowance.js';
import { createAppUser, findAuthUserByEmailAcrossOrgs } from '../repositories/team.js';
import { findUserByEmailAcrossOrgs, getUserById } from '../repositories/users.js';
import { randomBytes } from 'crypto';
import { getAuth } from '../auth.js';
import { webAppUrl } from '../lib/web-url.js';
import { createSamlClient, samlIdentifier, samlReplyUrl } from '../services/saml-client.js';
import { refreshCertificates } from '../services/saml-certificate-refresh.js';

export const samlRoute = new Hono();

const APP_URL = webAppUrl('http://localhost:3000');

/** Set-Cookie value for a Better Auth session: the name, signing and attributes Better Auth itself uses. */
async function signedSessionCookie(auth: ReturnType<typeof getAuth>, token: string, expiresAt: Date): Promise<string> {
  const ctx = await auth.$context;
  const { name, attributes } = ctx.authCookies.sessionToken;
  const sameSite = attributes.sameSite ?? 'lax';
  const signature = createHmac('sha256', ctx.secret).update(token).digest('base64');
  return [
    `${name}=${encodeURIComponent(`${token}.${signature}`)}`,
    `Path=${attributes.path ?? '/'}`,
    'HttpOnly',
    `Expires=${expiresAt.toUTCString()}`,
    `SameSite=${sameSite.charAt(0).toUpperCase()}${sameSite.slice(1).toLowerCase()}`,
    ...(attributes.secure ? ['Secure'] : []),
  ].join('; ');
}

const SIGNATURE_FAILURE = /signature/i;

/** Validates a reply. If the signature fails and the provider's metadata address is saved, reads its certificates once more and tries again. */
async function validateReply(
  db: ReturnType<typeof getDb>,
  orgId: string,
  config: SsoConfigRow,
  samlResponse: string,
): Promise<Profile | null> {
  try {
    return (await createSamlClient(db, orgId, config).validatePostResponseAsync({ SAMLResponse: samlResponse }))
      .profile;
  } catch (err) {
    if (!(err instanceof Error) || !SIGNATURE_FAILURE.test(err.message)) throw err;
    const refreshed = await refreshCertificates(db, orgId, config);
    if (!refreshed) throw err;
    return (await createSamlClient(db, orgId, refreshed).validatePostResponseAsync({ SAMLResponse: samlResponse }))
      .profile;
  }
}

// GET /api/auth/saml/discover?email=user@company.com — find org SSO by email domain
samlRoute.get('/discover', async (c) => {
  const email = c.req.query('email') ?? '';
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) return c.json({ error: 'Invalid email' }, 400);

  const db = getDb();
  const config = await findSsoConfigByEmailDomainAcrossOrgs(db, domain);

  if (!config?.idpSsoUrl || !config.idpCertificate || !config.emailDomainVerified) {
    return c.json({ error: 'Single sign-on is not set up for this email domain. Ask your admin to set it up.' }, 404);
  }

  return c.json({ orgId: config.orgId, loginUrl: `/api/auth/saml/login/${config.orgId}` });
});

// GET /api/auth/saml/metadata/:orgId — SP metadata XML
samlRoute.get('/metadata/:orgId', async (c) => {
  const orgId = c.req.param('orgId');
  const acsUrl = samlReplyUrl(orgId);
  const entityId = samlIdentifier(orgId);

  const xml = `<?xml version="1.0"?>
<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${entityId}">
  <SPSSODescriptor
    AuthnRequestsSigned="false"
    WantAssertionsSigned="true"
    protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <AssertionConsumerService
      Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST"
      Location="${acsUrl}"
      index="1"/>
    <NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</NameIDFormat>
  </SPSSODescriptor>
</EntityDescriptor>`;

  return c.body(xml, 200, { 'Content-Type': 'application/xml' });
});

// GET /api/auth/saml/login/:orgId — redirect user to IdP
samlRoute.get('/login/:orgId', async (c) => {
  const orgId = c.req.param('orgId');
  const db = getDb();

  const config = await getSsoConfig(db, orgId);

  if (!config?.idpSsoUrl || !config.idpCertificate) {
    return c.json({ error: 'SAML SSO is not configured for this organisation' }, 400);
  }

  const saml = createSamlClient(db, orgId, config);
  const url = await saml.getAuthorizeUrlAsync('', undefined);
  return c.redirect(url);
});

// POST /api/auth/saml/callback/:orgId — handle IdP assertion
samlRoute.post('/callback/:orgId', async (c) => {
  const orgId = c.req.param('orgId');
  const db = getDb();

  const config = await getSsoConfig(db, orgId);

  if (!config?.idpSsoUrl || !config.idpCertificate) {
    return c.redirect(`${APP_URL}/sign-in?error=saml_not_configured`);
  }

  let profile: Profile | null = null;

  try {
    const body = await c.req.parseBody();
    const samlResponse = body['SAMLResponse'];
    if (typeof samlResponse !== 'string') throw new Error('No SAMLResponse in body');

    profile = await validateReply(db, orgId, config, samlResponse);
  } catch (err) {
    console.error('[saml] assertion validation failed:', err);
    return c.redirect(`${APP_URL}/sign-in?error=saml_invalid`);
  }

  const email = profile?.nameID ?? profile?.email;
  if (!email) return c.redirect(`${APP_URL}/sign-in?error=saml_no_email`);

  // An organisation's identity provider may only sign in people at the email domain the organisation proved it owns.
  const emailDomain = email.split('@').pop()?.toLowerCase();
  if (!config.emailDomainVerified || !config.emailDomain || emailDomain !== config.emailDomain) {
    return c.redirect(`${APP_URL}/sign-in?error=saml_domain_mismatch`);
  }

  // Find or create the user
  let existingBaUser = await findAuthUserByEmailAcrossOrgs(db, email);

  const auth = getAuth();

  if (!existingBaUser) {
    // First-time SAML login — check if a placeholder user was provisioned via SCIM
    const scimUser = await findUserByEmailAcrossOrgs(db, email);

    if (scimUser && scimUser.orgId !== orgId) {
      return c.redirect(`${APP_URL}/sign-in?error=org_mismatch`);
    }

    // Create BA user (password-less; SAML is the credential)
    const userId = scimUser?.id ?? randomBytes(16).toString('hex');
    const displayName = (profile?.['displayName'] as string | undefined) ?? email.split('@')[0] ?? 'User';

    await createAuthUser(db, { id: userId, name: displayName, email, emailVerified: true });

    if (!scimUser) {
      // Not SCIM-provisioned — create app user and bootstrap org membership
      await createAppUser(db, { id: userId, email, name: displayName, orgId, orgRole: null });
      await startSeatAllowance(db, orgId, userId);
    }

    existingBaUser = {
      id: userId,
      name: displayName,
      firstName: '',
      lastName: '',
      email,
      emailVerified: true,
      image: null,
      twoFactorEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } else {
    // Verify they belong to this org
    const appUser = await getUserById(db, existingBaUser.id);
    if (!appUser || appUser.orgId !== orgId) {
      return c.redirect(`${APP_URL}/sign-in?error=org_mismatch`);
    }
  }

  // Create a BA session manually
  const sessionToken = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  if (!existingBaUser) return c.redirect(`${APP_URL}/sign-in?error=saml_user_missing`);

  try {
    await createAuthSession(db, {
      id: randomBytes(16).toString('hex'),
      token: sessionToken,
      userId: existingBaUser.id,
      expiresAt,
    });
  } catch (err) {
    console.error('[saml] failed to create session:', err);
    return c.redirect(`${APP_URL}/sign-in?error=saml_session_failed`);
  }

  const cookieValue = await signedSessionCookie(auth, sessionToken, expiresAt);
  c.header('Set-Cookie', cookieValue);
  return c.redirect(`${APP_URL}/dashboard`, 302);
});
