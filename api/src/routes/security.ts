import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { randomBytes, createHash } from 'crypto';
import { getDb } from '../database.js';
import { orgs, users, ssoConfigs, scimTokens } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { getAuth } from '../auth.js';
import type { HonoEnv } from '../hono-types.js';

export const securityRoute = new Hono<HonoEnv>();

securityRoute.use(orgContext);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// ─── MFA Enforcement ─────────────────────────────────────────────────────────

// GET /api/security/mfa-enforcement
securityRoute.get('/mfa-enforcement', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  return c.json({ mfaRequired: org?.mfaRequired ?? false, ssoOnly: org?.ssoOnly ?? false });
});

const mfaEnforcementSchema = z.object({
  mfaRequired: z.boolean(),
});

// PATCH /api/security/mfa-enforcement
securityRoute.patch(
  '/mfa-enforcement',
  zValidator('json', mfaEnforcementSchema),
  async c => {
    const orgId = c.get('orgId');
    const { mfaRequired } = c.req.valid('json');
    const db = getDb();

    const user = await db.query.users.findFirst({ where: eq(users.id, c.get('userId')) });
    if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
      return c.json({ error: 'Only org owners and admins can change MFA enforcement' }, 403);
    }

    await db.update(orgs).set({ mfaRequired }).where(eq(orgs.id, orgId));
    return c.json({ mfaRequired });
  }
);

// ─── SSO Config (SAML) ───────────────────────────────────────────────────────

// GET /api/security/sso
securityRoute.get('/sso', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const config = await db.query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });

  if (!config) return c.json({ config: null });

  // Never return private key
  return c.json({
    config: {
      id: config.id,
      provider: config.provider,
      idpEntityId: config.idpEntityId,
      idpMetadataUrl: config.idpMetadataUrl,
      idpSsoUrl: config.idpSsoUrl,
      emailDomain: config.emailDomain,
      hasIdpMetadataXml: !!config.idpMetadataXml,
      hasIdpCertificate: !!config.idpCertificate,
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    },
  });
});

// GET /api/security/sso/sp-metadata — the XML metadata to give to the IdP
securityRoute.get('/sso/sp-metadata', async c => {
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
securityRoute.put('/sso', zValidator('json', ssoConfigSchema), async c => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const user = await db.query.users.findFirst({ where: eq(users.id, c.get('userId')) });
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
      const res = await fetch(body.idpMetadataUrl);
      if (res.ok) {
        resolvedMetadataXml = await res.text();
        // Basic XML parsing for common fields
        const entityMatch = resolvedMetadataXml.match(/entityID="([^"]+)"/);
        const ssoMatch = resolvedMetadataXml.match(/SingleSignOnService[^>]+Location="([^"]+)"/);
        const certMatch = resolvedMetadataXml.match(/<X509Certificate[^>]*>([^<]+)<\/X509Certificate>/);
        if (entityMatch?.[1]) resolvedEntityId = entityMatch[1];
        if (ssoMatch?.[1]) resolvedSsoUrl = ssoMatch[1];
        if (certMatch?.[1]) resolvedCertificate = certMatch[1].trim();
      }
    } catch {
      return c.json({ error: 'Failed to fetch IdP metadata URL' }, 400);
    }
  }

  const existing = await db.query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });

  if (existing) {
    await db
      .update(ssoConfigs)
      .set({
        idpMetadataUrl: body.idpMetadataUrl,
        idpMetadataXml: resolvedMetadataXml,
        idpEntityId: resolvedEntityId,
        idpSsoUrl: resolvedSsoUrl,
        idpCertificate: resolvedCertificate,
        emailDomain: body.emailDomain ?? existing.emailDomain,
        updatedAt: new Date(),
      })
      .where(eq(ssoConfigs.orgId, orgId));
  } else {
    await db.insert(ssoConfigs).values({
      orgId,
      idpMetadataUrl: body.idpMetadataUrl,
      idpMetadataXml: resolvedMetadataXml,
      idpEntityId: resolvedEntityId,
      idpSsoUrl: resolvedSsoUrl,
      idpCertificate: resolvedCertificate,
      emailDomain: body.emailDomain,
    });
  }

  return c.json({ ok: true });
});

// DELETE /api/security/sso — remove SAML config
securityRoute.delete('/sso', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const user = await db.query.users.findFirst({ where: eq(users.id, c.get('userId')) });
  if (user?.orgRole !== 'org_owner') {
    return c.json({ error: 'Only the org owner can remove SSO configuration' }, 403);
  }

  await db.delete(ssoConfigs).where(eq(ssoConfigs.orgId, orgId));
  // Also disable SSO-only mode when removing config
  await db.update(orgs).set({ ssoOnly: false }).where(eq(orgs.id, orgId));
  return c.json({ ok: true });
});

// PATCH /api/security/sso/sso-only — toggle SSO-only login
securityRoute.patch(
  '/sso/sso-only',
  zValidator('json', z.object({ ssoOnly: z.boolean() })),
  async c => {
    const orgId = c.get('orgId');
    const { ssoOnly } = c.req.valid('json');
    const db = getDb();

    const user = await db.query.users.findFirst({ where: eq(users.id, c.get('userId')) });
    if (user?.orgRole !== 'org_owner') {
      return c.json({ error: 'Only the org owner can toggle SSO-only mode' }, 403);
    }

    if (ssoOnly) {
      const config = await db.query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });
      if (!config) return c.json({ error: 'Configure SAML SSO before enabling SSO-only mode' }, 400);
    }

    await db.update(orgs).set({ ssoOnly }).where(eq(orgs.id, orgId));
    return c.json({ ssoOnly });
  }
);

// ─── Backup codes ────────────────────────────────────────────────────────────

// POST /api/security/backup-codes/generate — regenerate backup codes via BA
securityRoute.post('/backup-codes/generate', async c => {
  const auth = getAuth();
  try {
    const result = await auth.api.generateBackupCodes({
      headers: c.req.raw.headers,
      body: {},
    });
    return c.json(result);
  } catch {
    return c.json({ error: 'Enable two-factor authentication before generating backup codes' }, 400);
  }
});

// GET /api/security/backup-codes/view
securityRoute.get('/backup-codes/view', async c => {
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
securityRoute.get('/scim/tokens', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const tokens = await db.query.scimTokens.findMany({
    where: eq(scimTokens.orgId, orgId),
    columns: { tokenHash: false }, // never expose the hash
  });
  return c.json({ tokens });
});

const createScimTokenSchema = z.object({
  name: z.string().min(1).max(100).default('Default'),
});

// POST /api/security/scim/tokens — generate a new SCIM token
securityRoute.post('/scim/tokens', zValidator('json', createScimTokenSchema), async c => {
  const orgId = c.get('orgId');
  const { name } = c.req.valid('json');
  const db = getDb();

  const user = await db.query.users.findFirst({ where: eq(users.id, c.get('userId')) });
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can manage SCIM tokens' }, 403);
  }

  const rawToken = `scim_${randomBytes(32).toString('hex')}`;
  const tokenHash = hashToken(rawToken);

  const [token] = await db
    .insert(scimTokens)
    .values({ orgId, name, tokenHash })
    .returning({ id: scimTokens.id, name: scimTokens.name, createdAt: scimTokens.createdAt });

  // Return the raw token ONCE — it cannot be retrieved again
  return c.json({ token: { ...token, rawToken } }, 201);
});

// DELETE /api/security/scim/tokens/:id — revoke a SCIM token
securityRoute.delete('/scim/tokens/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const user = await db.query.users.findFirst({ where: eq(users.id, c.get('userId')) });
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only org owners and admins can manage SCIM tokens' }, 403);
  }

  await db.delete(scimTokens).where(and(eq(scimTokens.id, id), eq(scimTokens.orgId, orgId)));
  return c.json({ ok: true });
});
