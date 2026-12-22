import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { randomBytes, createHash } from 'crypto';
import { resolveTxt } from 'node:dns/promises';
import { getDb, getOwnerDb } from '../database.js';
import { getOrg, setMfaRequired, setSsoOnly } from '../repositories/orgs.js';
import { lacksOwnTwoFactor } from '../repositories/two-factor.js';
import { createScimToken, deleteScimToken, listScimTokens } from '../repositories/scim-tokens.js';
import {
  deleteSsoConfig,
  getSsoConfig,
  markSsoEmailDomainVerified,
  saveSsoConfig,
} from '../repositories/sso-configs.js';
import { getUserOrgRole } from '../repositories/users.js';
import { orgContext } from '../middleware/org-context.js';
import { getAuth } from '../auth.js';
import { fetchPublicHttpsText } from '../lib/safe-fetch.js';
import { joinCertificates, latestCertificateExpiry, readSigningCertificates } from '../services/saml-certificates.js';
import { samlIdentifier, samlReplyUrl } from '../services/saml-client.js';
import { startTestSignIn } from '../services/saml-test-connection.js';
import type { HonoEnv } from '../hono-types.js';

export const securityRoute = new Hono<HonoEnv>();

securityRoute.use(orgContext);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// ─── MFA Enforcement ─────────────────────────────────────────────────────────

// GET /api/security/mfa-enforcement
securityRoute.get('/mfa-enforcement', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const org = await getOrg(db, orgId);
  return c.json({ mfaRequired: org?.mfaRequired ?? false, ssoOnly: org?.ssoOnly ?? false });
});

const mfaEnforcementSchema = z.object({
  mfaRequired: z.boolean(),
});

// PATCH /api/security/mfa-enforcement
securityRoute.patch('/mfa-enforcement', zValidator('json', mfaEnforcementSchema), async (c) => {
  const orgId = c.get('orgId');
  const { mfaRequired } = c.req.valid('json');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can change MFA enforcement' }, 403);
  }

  if (mfaRequired && (await lacksOwnTwoFactor(getOwnerDb(), c.get('userId')))) {
    return c.json({ error: 'Set up your own two-factor sign-in first.' }, 400);
  }

  await setMfaRequired(db, orgId, mfaRequired);
  return c.json({ mfaRequired });
});

// ─── SSO Config (SAML) ───────────────────────────────────────────────────────

/** The DNS record that proves the organisation owns the email domain it routes SAML sign-ins for. */
function domainVerification(orgId: string, domain: string, verified: boolean) {
  return { domain, host: `_channelops.${domain}`, value: `channelops-verify-sso=${orgId}`, verified };
}

// GET /api/security/sso
securityRoute.get('/sso', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const config = await getSsoConfig(db, orgId);
  const serviceProvider = { replyUrl: samlReplyUrl(orgId), identifier: samlIdentifier(orgId) };
  if (!config) return c.json({ config: null, serviceProvider });

  // Never return private key
  return c.json({
    serviceProvider,
    config: {
      id: config.id,
      provider: config.provider,
      idpEntityId: config.idpEntityId,
      idpMetadataUrl: config.idpMetadataUrl,
      idpSsoUrl: config.idpSsoUrl,
      emailDomain: config.emailDomain,
      emailDomainVerified: config.emailDomainVerified,
      domainVerification: config.emailDomain
        ? domainVerification(orgId, config.emailDomain, config.emailDomainVerified)
        : null,
      hasIdpMetadataXml: !!config.idpMetadataXml,
      hasIdpCertificate: !!config.idpCertificate,
      certificateExpiresAt: latestCertificateExpiry(config.idpCertificate),
      testedAt: config.ssoTestedAt,
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    },
  });
});

// POST /api/security/sso/test — start a sign-in at the provider that only tests the connection
securityRoute.post('/sso/test', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can test SSO' }, 403);
  }
  const config = await getSsoConfig(db, orgId);
  if (!config?.idpSsoUrl || !config.idpCertificate) {
    return c.json({ error: 'Save your identity provider details first.' }, 400);
  }
  if (!config.emailDomainVerified) {
    return c.json({ error: 'Prove you own your email domain first, then run the test.' }, 400);
  }
  try {
    return c.json({ url: await startTestSignIn(db, orgId, config, c.get('userId')) });
  } catch {
    return c.json({ error: 'Could not start the test. Check your provider details and try again.' }, 502);
  }
});

// GET /api/security/sso/sp-metadata — the XML metadata to give to the IdP
securityRoute.get('/sso/sp-metadata', async (c) => {
  const orgId = c.get('orgId');
  const baseUrl = process.env['BETTER_AUTH_URL'] ?? 'http://localhost:3001';
  const acsUrl = `${baseUrl}/api/auth/saml/callback/${orgId}`;
  const entityId = `${baseUrl}/api/auth/saml/metadata/${orgId}`;

  const xml = `<?xml version="1.0"?>
<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata"
  entityID="${entityId}">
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

const ssoConfigSchema = z.object({
  idpMetadataUrl: z.string().url().optional(),
  idpMetadataXml: z.string().optional(),
  idpEntityId: z.string().optional(),
  idpSsoUrl: z.string().url().optional(),
  idpCertificate: z.string().optional(),
  emailDomain: z.string().toLowerCase().optional(),
});

// PUT /api/security/sso — create or update SAML config
securityRoute.put('/sso', zValidator('json', ssoConfigSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can configure SSO' }, 403);
  }

  // If metadata URL provided, fetch and parse it
  let resolvedEntityId = body.idpEntityId;
  let resolvedSsoUrl = body.idpSsoUrl;
  let resolvedCertificate = body.idpCertificate;
  let resolvedMetadataXml = body.idpMetadataXml;

  if (body.idpMetadataUrl) {
    try {
      resolvedMetadataXml = await fetchPublicHttpsText(body.idpMetadataUrl);
      const entityMatch = resolvedMetadataXml.match(/entityID="([^"]+)"/);
      const ssoMatch = resolvedMetadataXml.match(/SingleSignOnService[^>]+Location="([^"]+)"/);
      if (entityMatch?.[1]) resolvedEntityId = entityMatch[1];
      if (ssoMatch?.[1]) resolvedSsoUrl = ssoMatch[1];
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Failed to fetch IdP metadata URL';
      return c.json({ error: `Could not read the IdP metadata address. ${reason}` }, 400);
    }
  }

  if (resolvedMetadataXml) {
    const found = readSigningCertificates(resolvedMetadataXml, body.idpEntityId ?? resolvedEntityId);
    if (found.length > 0 && (body.idpMetadataUrl || !body.idpCertificate?.trim())) {
      resolvedCertificate = joinCertificates(found);
    } else if (found.length === 0 && !resolvedCertificate?.trim()) {
      return c.json(
        { error: 'That metadata has no signing certificate. Ask your identity provider for its metadata.' },
        400,
      );
    }
  }

  try {
    await saveSsoConfig(
      db,
      orgId,
      {
        idpMetadataUrl: body.idpMetadataUrl,
        idpMetadataXml: resolvedMetadataXml,
        idpEntityId: resolvedEntityId,
        idpSsoUrl: resolvedSsoUrl,
        idpCertificate: resolvedCertificate,
        emailDomain: body.emailDomain,
      },
      getOwnerDb(),
    );
  } catch (err) {
    if (err instanceof Error && /already verified/.test(err.message)) return c.json({ error: err.message }, 409);
    throw err;
  }

  const org = await getOrg(db, orgId);
  const ssoOnlyTurnedOff = !!org?.ssoOnly;
  if (ssoOnlyTurnedOff) await setSsoOnly(db, orgId, false);

  const saved = await getSsoConfig(db, orgId);
  return c.json({
    ok: true,
    ssoOnlyTurnedOff,
    ...(saved?.emailDomain && {
      domainVerification: domainVerification(orgId, saved.emailDomain, saved.emailDomainVerified),
    }),
  });
});

// POST /api/security/sso/verify-domain — check the DNS record that proves the organisation owns its email domain
securityRoute.post('/sso/verify-domain', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can configure SSO' }, 403);
  }
  const config = await getSsoConfig(db, orgId);
  if (!config?.emailDomain) return c.json({ error: 'Set an email domain for SSO first' }, 400);

  const record = domainVerification(orgId, config.emailDomain, false);
  let verified = config.emailDomainVerified;
  let message = 'TXT record not found. DNS changes can take up to 48 hours to propagate.';
  if (!verified) {
    try {
      verified = (await resolveTxt(record.host)).flat().includes(record.value);
    } catch {
      message = 'Could not look up the DNS record. Make sure the TXT record has been added.';
    }
    if (verified) await markSsoEmailDomainVerified(db, orgId);
  }
  return c.json({ ...record, verified, message: verified ? 'Domain verified.' : message });
});

// DELETE /api/security/sso — remove SAML config
securityRoute.delete('/sso', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (user?.orgRole !== 'org_owner') {
    return c.json({ error: 'Only the org owner can remove SSO configuration' }, 403);
  }

  await deleteSsoConfig(db, orgId);
  // Also disable SSO-only mode when removing config
  await setSsoOnly(db, orgId, false);
  return c.json({ ok: true });
});

// PATCH /api/security/sso/sso-only — toggle SSO-only login
securityRoute.patch('/sso/sso-only', zValidator('json', z.object({ ssoOnly: z.boolean() })), async (c) => {
  const orgId = c.get('orgId');
  const { ssoOnly } = c.req.valid('json');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (user?.orgRole !== 'org_owner') {
    return c.json({ error: 'Only the org owner can toggle SSO-only mode' }, 403);
  }

  if (ssoOnly) {
    const config = await getSsoConfig(db, orgId);
    if (!config) return c.json({ error: 'Configure SAML SSO before enabling SSO-only mode' }, 400);
    if (!config.ssoTestedAt) {
      return c.json(
        { error: 'Run Test connection first. SSO only can be turned on once a test sign-in has passed.' },
        400,
      );
    }
  }

  await setSsoOnly(db, orgId, ssoOnly);
  return c.json({ ssoOnly });
});

// ─── Backup codes ────────────────────────────────────────────────────────────

// POST /api/security/backup-codes/generate — regenerate backup codes via BA
securityRoute.post('/backup-codes/generate', async (c) => {
  const auth = getAuth();
  try {
    const result = await auth.api.generateBackupCodes({
      headers: c.req.raw.headers,
      body: {},
    });
    return c.json(result);
  } catch {
    return c.json({ error: 'Turn on two-factor sign-in first.' }, 400);
  }
});

// GET /api/security/backup-codes/view
securityRoute.get('/backup-codes/view', async (c) => {
  const auth = getAuth();
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: 'Unauthorized' }, 401);
    const result = await auth.api.viewBackupCodes({
      body: { userId: session.user.id },
    });
    return c.json(result);
  } catch {
    return c.json({ error: 'Two-factor authentication is not enabled' }, 400);
  }
});

// ─── SCIM Tokens (Scale+) ────────────────────────────────────────────────────

// GET /api/security/scim/tokens
securityRoute.get('/scim/tokens', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const tokens = await listScimTokens(db, orgId);
  return c.json({ tokens });
});

const createScimTokenSchema = z.object({
  name: z.string().min(1).max(100).default('Default'),
});

// POST /api/security/scim/tokens — generate a new SCIM token
securityRoute.post('/scim/tokens', zValidator('json', createScimTokenSchema), async (c) => {
  const orgId = c.get('orgId');
  const { name } = c.req.valid('json');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can manage SCIM tokens' }, 403);
  }

  const rawToken = `scim_${randomBytes(32).toString('hex')}`;
  const tokenHash = hashToken(rawToken);

  const token = await createScimToken(db, orgId, name, tokenHash);

  // Return the raw token ONCE — it cannot be retrieved again
  return c.json({ token: { ...token, rawToken } }, 201);
});

// DELETE /api/security/scim/tokens/:id — revoke a SCIM token
securityRoute.delete('/scim/tokens/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const user = await getUserOrgRole(db, c.get('userId'), orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can manage SCIM tokens' }, 403);
  }

  await deleteScimToken(db, orgId, id);
  return c.json({ ok: true });
});
