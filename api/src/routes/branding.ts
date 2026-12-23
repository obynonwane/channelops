import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { resolveTxt } from 'node:dns/promises';
import { getDb, getOwnerDb } from '../database.js';
import {
  clearOrgCustomDomain,
  clearOrgEmailDomain,
  findOrgByCustomDomainAcrossOrgs,
  getOrg,
  markOrgCustomDomainVerified,
  registerOrgEmailDomain,
  setOrgEmailDomainVerified,
  updateOrgBranding,
} from '../repositories/orgs.js';
import { getPlatformConnectionsByOrg } from '../repositories/platform-connections.js';
import {
  LOGO_MAX_BYTES,
  dropReplacedLogo,
  logoIsStoredJpeg,
  removeOrgLogo,
  slackNeedsReconnect,
  uploadOrgLogo,
} from '../services/org-logo.js';
import { orgContext } from '../middleware/org-context.js';
import { requireBrandingEditAccess, requireOrgAdmin, requireOrgOwner } from '../middleware/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const brandingRoute = new Hono<HonoEnv>();

brandingRoute.use(orgContext);

// ── GET /api/branding ────────────────────────────────────────────────────────

brandingRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await getOrg(db, orgId);

  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  return c.json({
    branding: {
      displayName: org.displayName,
      logoUrl: org.logoUrl,
      emailFromName: org.emailFromName,
      emailDomain: org.emailDomain,
      emailDomainVerified: org.emailDomainVerified,
      customDomain: org.customDomain,
      plan: org.plan,
      logoIsJpeg: logoIsStoredJpeg(orgId, org.logoUrl),
      slackNeedsReconnect: slackNeedsReconnect(await getPlatformConnectionsByOrg(db, orgId, 'slack')),
    },
  });
});

// ── POST / DELETE /api/branding/logo ─────────────────────────────────────────

const requireLogoEditor = requireOrgAdmin('Only Org Owners and Org Admins can change branding');

const logoBodyLimit = bodyLimit({
  maxSize: LOGO_MAX_BYTES + 64 * 1024,
  onError: (c) => c.json({ error: 'That picture is larger than 1 MB. Use a smaller one.' }, 400),
});

brandingRoute.post('/logo', requireLogoEditor, logoBodyLimit, async (c) => {
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json({ error: 'Choose a picture to upload.' }, 400);
  }
  const file = form.get('file');
  if (!(file instanceof File)) return c.json({ error: 'Choose a picture to upload.' }, 400);
  const result = await uploadOrgLogo(getDb(), c.get('orgId'), {
    type: file.type,
    size: file.size,
    bytes: Buffer.from(await file.arrayBuffer()),
  });
  if (!result.ok) return c.json({ error: result.error }, result.status);
  return c.json({ logoUrl: result.logoUrl }, 201);
});

brandingRoute.delete('/logo', requireLogoEditor, async (c) => {
  await removeOrgLogo(getDb(), c.get('orgId'));
  return c.body(null, 204);
});

// ── PATCH /api/branding ──────────────────────────────────────────────────────

const patchSchema = z.object({
  displayName: z.string().max(80).nullable().optional(),
  logoUrl: z.string().url().max(2048).nullable().optional(),
  emailFromName: z.string().max(80).nullable().optional(),
  customDomain: z.string().max(253).nullable().optional(),
});

function nameLogoAndSenderUpdates(body: {
  displayName?: string | null | undefined;
  logoUrl?: string | null | undefined;
  emailFromName?: string | null | undefined;
}) {
  const updates: Record<string, string | null> = {};
  if (body.displayName !== undefined) updates['displayName'] = body.displayName;
  if (body.logoUrl !== undefined) updates['logoUrl'] = body.logoUrl;
  if (body.emailFromName !== undefined) updates['emailFromName'] = body.emailFromName;
  return updates;
}

async function domainClaimedByAnother(orgId: string, domain: string) {
  const claimedBy = await findOrgByCustomDomainAcrossOrgs(getOwnerDb(), domain);
  return !!claimedBy && claimedBy.id !== orgId && claimedBy.customDomainVerified;
}

brandingRoute.patch('/', requireBrandingEditAccess, zValidator('json', patchSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const updates: Record<string, string | boolean | Date | null> = nameLogoAndSenderUpdates(body);
  if (body.customDomain !== undefined) {
    if (body.customDomain && (await domainClaimedByAnother(orgId, body.customDomain))) {
      return c.json({ error: 'That domain is already used by another organisation' }, 409);
    }
    updates['customDomain'] = body.customDomain;
    // A different domain has not been proven yet, whatever the previous one was.
    updates['customDomainVerified'] = false;
    updates['customDomainVerifiedAt'] = null;
  }

  if (Object.keys(updates).length === 0) {
    return c.json({ error: 'No fields to update' }, 400);
  }

  const before = body.logoUrl !== undefined ? (await getOrg(db, orgId))?.logoUrl : undefined;
  const updated = await updateOrgBranding(db, orgId, updates);
  if (body.logoUrl !== undefined) await dropReplacedLogo(orgId, before, body.logoUrl);

  return c.json({ branding: updated });
});

// ── Email domain management ───────────────────────────────────────────────────
// POST /api/branding/email-domain  — register a sending domain with Resend
// GET  /api/branding/email-domain/dns — fetch current DNS record status
// POST /api/branding/email-domain/verify — re-trigger verification check
// DELETE /api/branding/email-domain — remove domain from Resend + clear DB

type ResendDnsRecord = {
  record: string;
  name: string;
  type: string;
  value: string;
  ttl: string;
  status: string;
  priority?: number;
};

type ResendDomainResponse = {
  id: string;
  name: string;
  status: string;
  records: ResendDnsRecord[];
};

async function resendDomainRequest(method: string, path: string, body?: unknown): Promise<ResendDomainResponse> {
  const apiKey = process.env['RESEND_API_KEY'];
  if (!apiKey) throw new Error('RESEND_API_KEY is not configured');

  const res = await fetch(`https://api.resend.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Resend API error ${res.status}: ${text}`);
  }

  return res.json() as Promise<ResendDomainResponse>;
}

const emailDomainSchema = z.object({
  domain: z.string().min(3).max(253),
});

brandingRoute.post(
  '/email-domain',
  requireOrgAdmin('Only Org Owners and Org Admins can change the email sending domain'),
  zValidator('json', emailDomainSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const { domain } = c.req.valid('json');
    const db = getDb();

    const org = await getOrg(db, orgId);

    // Remove existing Resend domain if one was already registered
    const resendKey = process.env['RESEND_API_KEY'];
    if (resendKey && org?.emailDomainResendId) {
      try {
        await fetch(`https://api.resend.com/domains/${org.emailDomainResendId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${resendKey}` },
        });
      } catch {
        // Non-fatal — Resend domain may already be gone
      }
    }

    let resendDomain: ResendDomainResponse;
    try {
      resendDomain = await resendDomainRequest('POST', '/domains', { name: domain });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Failed to register domain' }, 502);
    }

    await registerOrgEmailDomain(db, orgId, domain, resendDomain.id);

    return c.json({ domain: resendDomain }, 201);
  },
);

brandingRoute.get(
  '/email-domain/dns',
  requireOrgAdmin('Only Org Owners and Org Admins can manage the email sending domain'),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    const org = await getOrg(db, orgId);

    if (!org?.emailDomainResendId) {
      return c.json({ error: 'No email domain registered' }, 404);
    }

    let resendDomain: ResendDomainResponse;
    try {
      resendDomain = await resendDomainRequest('GET', `/domains/${org.emailDomainResendId}`);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Failed to fetch DNS status' }, 502);
    }

    // Sync verified state to DB
    const isVerified = resendDomain.status === 'verified';
    if (isVerified !== org.emailDomainVerified) {
      await setOrgEmailDomainVerified(db, orgId, isVerified);
    }

    return c.json({
      domain: org.emailDomain,
      status: resendDomain.status,
      verified: isVerified,
      records: resendDomain.records,
    });
  },
);

brandingRoute.post(
  '/email-domain/verify',
  requireOrgAdmin('Only Org Owners and Org Admins can manage the email sending domain'),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    const org = await getOrg(db, orgId);

    if (!org?.emailDomainResendId) {
      return c.json({ error: 'No email domain registered' }, 404);
    }

    let resendDomain: ResendDomainResponse;
    try {
      // Trigger re-verification, then fetch updated status
      await fetch(`https://api.resend.com/domains/${org.emailDomainResendId}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env['RESEND_API_KEY']}` },
      });
      resendDomain = await resendDomainRequest('GET', `/domains/${org.emailDomainResendId}`);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Verification check failed' }, 502);
    }

    const isVerified = resendDomain.status === 'verified';
    await setOrgEmailDomainVerified(db, orgId, isVerified);
    return c.json({ domain: org.emailDomain, status: resendDomain.status, verified: isVerified });
  },
);

brandingRoute.delete(
  '/email-domain',
  requireOrgAdmin('Only Org Owners and Org Admins can manage the email sending domain'),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    const org = await getOrg(db, orgId);

    const deleteKey = process.env['RESEND_API_KEY'];
    if (deleteKey && org?.emailDomainResendId) {
      try {
        await fetch(`https://api.resend.com/domains/${org.emailDomainResendId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${deleteKey}` },
        });
      } catch {
        // Non-fatal
      }
    }

    await clearOrgEmailDomain(db, orgId);

    return c.json({ ok: true });
  },
);

// ── GET /api/branding/custom-domain — get custom domain status + DNS instructions ─

brandingRoute.get(
  '/custom-domain',
  requireOrgAdmin('Only Org Owners and Org Admins can view the custom domain setup'),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    const org = await getOrg(db, orgId);

    if (!org) return c.json({ error: 'Organisation not found' }, 404);

    const domain = org.customDomain;
    const cnameTarget = process.env['CNAME_TARGET'] ?? 'custom.channelops.app';

    const dnsRecords = domain
      ? [
          {
            type: 'CNAME',
            host: domain,
            value: cnameTarget,
            ttl: 3600,
            purpose: 'Route your domain to ChannelOps',
          },
          {
            type: 'TXT',
            host: `_channelops.${domain}`,
            value: `channelops-verify=${orgId}`,
            ttl: 3600,
            purpose: 'Verify domain ownership',
          },
        ]
      : [];

    return c.json({
      domain,
      verified: org.customDomainVerified,
      verifiedAt: org.customDomainVerifiedAt,
      dnsRecords,
      cnameTarget,
    });
  },
);

// ── POST /api/branding/custom-domain/verify — check TXT ownership record ────────

brandingRoute.post(
  '/custom-domain/verify',
  requireOrgOwner('Only the Org Owner can manage the custom domain'),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    const org = await getOrg(db, orgId);

    if (!org?.customDomain) {
      return c.json({ error: 'No custom domain configured' }, 400);
    }

    const expectedTxt = `channelops-verify=${orgId}`;
    const txtHost = `_channelops.${org.customDomain}`;

    let verified = false;
    let message = 'TXT record not found. DNS changes can take up to 48 hours to propagate.';

    try {
      const records = await resolveTxt(txtHost);
      const flat = records.flat();
      verified = flat.some((r) => r === expectedTxt);
      if (verified) {
        message = 'Domain verified successfully.';
        await markOrgCustomDomainVerified(db, orgId);
      }
    } catch {
      message = 'Could not look up DNS record. Make sure the TXT record has been added.';
    }

    return c.json({ verified, message, domain: org.customDomain });
  },
);

// ── DELETE /api/branding/custom-domain — remove custom domain ───────────────────

brandingRoute.delete(
  '/custom-domain',
  requireOrgOwner('Only the Org Owner can manage the custom domain'),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    await clearOrgCustomDomain(db, orgId);

    return c.json({ ok: true });
  },
);
