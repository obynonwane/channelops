import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  countEmailDomains,
  createEmailDomain,
  deleteEmailDomain,
  demotePrimaryEmailDomain,
  findEmailDomainByName,
  getEmailDomain,
  listEmailDomains,
  promoteOldestEmailDomain,
  saveEmailDomainChanges,
  updateEmailDomain,
} from '../repositories/org-email-domains.js';
import type { EmailDomainChanges } from '../repositories/org-email-domains.js';
import { orgContext } from '../middleware/org-context.js';
import { isAdminOfAnySpace, isOrgAdmin } from '../lib/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const emailDomainsRoute = new Hono<HonoEnv>();

emailDomainsRoute.use(orgContext);

const ONLY_ORG_ADMINS = 'Only an Org Owner or Org Admin can add, verify, change or remove email domains.';

// Space Admins may read the list of names (to choose a sender for their Space); everything else is for org admins.
emailDomainsRoute.use(async (c, next) => {
  const listing = c.req.method === 'GET' && c.req.path.replace(/\/$/, '').endsWith('/email-domains');
  if (isOrgAdmin(c.get('orgRole')) || listing) return next();
  return c.json({ error: ONLY_ORG_ADMINS }, 403);
});

// ── shared Resend helper ──────────────────────────────────────────────────────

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

async function resendRequest(method: string, path: string, body?: unknown): Promise<ResendDomainResponse> {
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
    let humanMsg: string;
    try {
      const body = JSON.parse(text) as { message?: string };
      humanMsg = body.message ?? text;
    } catch {
      humanMsg = text;
    }
    if (res.status === 401 || res.status === 403) {
      humanMsg = 'Resend API key is not configured or is invalid. Add RESEND_API_KEY to your environment.';
    }
    throw new Error(humanMsg);
  }

  return res.json() as Promise<ResendDomainResponse>;
}

// ── GET /api/email-domains ────────────────────────────────────────────────────

emailDomainsRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  if (isOrgAdmin(c.get('orgRole'))) return c.json({ domains: await listEmailDomains(db, orgId) });

  if (!(await isAdminOfAnySpace(db, c.get('userId'), c.get('orgRole')))) {
    return c.json({ error: 'Only a Space Admin, an Org Owner or an Org Admin can see email domains.' }, 403);
  }
  const domains = await listEmailDomains(db, orgId);
  return c.json({
    domains: domains.map((d) => ({ id: d.id, domain: d.domain, status: d.status, isPrimary: d.isPrimary })),
  });
});

// ── POST /api/email-domains — register new domain with Resend ─────────────────

const addDomainSchema = z.object({
  domain: z.string().min(3).max(253),
  fromName: z.string().max(80).optional().default(''),
  fromAddress: z.string().max(80).optional().default(''),
});

emailDomainsRoute.post('/', zValidator('json', addDomainSchema), async (c) => {
  const orgId = c.get('orgId');
  const { domain, fromName, fromAddress } = c.req.valid('json');
  const db = getDb();

  // Check if domain already exists for this org
  const existing = await findEmailDomainByName(db, orgId, domain);
  if (existing) return c.json({ error: 'Domain already registered' }, 409);

  // Determine if this will be the first (primary) domain
  const isPrimary = (await countEmailDomains(db, orgId)) === 0;

  let resendDomain: ResendDomainResponse;
  try {
    resendDomain = await resendRequest('POST', '/domains', { name: domain });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Failed to register domain with Resend' }, 502);
  }

  const row = await createEmailDomain(db, {
    orgId,
    domain,
    resendDomainId: resendDomain.id,
    status: resendDomain.status,
    fromName: fromName ?? '',
    fromAddress: fromAddress ?? '',
    dnsRecords: resendDomain.records as unknown as Record<string, unknown>[],
    isPrimary,
  });

  return c.json({ domain: row }, 201);
});

// ── GET /api/email-domains/:id/dns — fetch DNS records from Resend ────────────

emailDomainsRoute.get('/:id/dns', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const row = await getEmailDomain(db, orgId, id);
  if (!row) return c.json({ error: 'Domain not found' }, 404);
  if (!row.resendDomainId) return c.json({ error: 'Domain not yet registered with Resend' }, 409);

  let resendDomain: ResendDomainResponse;
  try {
    resendDomain = await resendRequest('GET', `/domains/${row.resendDomainId}`);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Failed to fetch DNS status' }, 502);
  }

  const isVerified = resendDomain.status === 'verified';

  // Sync status back to DB
  if (resendDomain.status !== row.status || isVerified !== (row.status === 'verified')) {
    await saveEmailDomainChanges(db, orgId, id, {
      status: resendDomain.status,
      dnsRecords: resendDomain.records as unknown as Record<string, unknown>[],
      updatedAt: new Date(),
    });
  }

  return c.json({
    id: row.id,
    domain: row.domain,
    status: resendDomain.status,
    verified: isVerified,
    records: resendDomain.records,
  });
});

// ── POST /api/email-domains/:id/verify — trigger re-verification ──────────────

emailDomainsRoute.post('/:id/verify', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const row = await getEmailDomain(db, orgId, id);
  if (!row) return c.json({ error: 'Domain not found' }, 404);
  if (!row.resendDomainId) return c.json({ error: 'Domain not registered with Resend' }, 409);

  try {
    const apiKey = process.env['RESEND_API_KEY'];
    await fetch(`https://api.resend.com/domains/${row.resendDomainId}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
  } catch {
    // Non-fatal — continue to fetch current status
  }

  let resendDomain: ResendDomainResponse;
  try {
    resendDomain = await resendRequest('GET', `/domains/${row.resendDomainId}`);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Verification check failed' }, 502);
  }

  await saveEmailDomainChanges(db, orgId, id, {
    status: resendDomain.status,
    dnsRecords: resendDomain.records as unknown as Record<string, unknown>[],
    updatedAt: new Date(),
  });

  return c.json({
    id: row.id,
    domain: row.domain,
    status: resendDomain.status,
    verified: resendDomain.status === 'verified',
  });
});

// ── PATCH /api/email-domains/:id — update fromName / fromAddress / isPrimary ──

const patchDomainSchema = z.object({
  fromName: z.string().max(80).optional(),
  fromAddress: z.string().max(80).optional(),
  isPrimary: z.boolean().optional(),
});

emailDomainsRoute.patch('/:id', zValidator('json', patchDomainSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const row = await getEmailDomain(db, orgId, id);
  if (!row) return c.json({ error: 'Domain not found' }, 404);

  // If promoting to primary, demote current primary first
  if (body.isPrimary) {
    await demotePrimaryEmailDomain(db, orgId);
  }

  const updates: EmailDomainChanges = { updatedAt: new Date() };
  if (body.fromName !== undefined) updates.fromName = body.fromName;
  if (body.fromAddress !== undefined) updates.fromAddress = body.fromAddress;
  if (body.isPrimary !== undefined) updates.isPrimary = body.isPrimary;

  const updated = await updateEmailDomain(db, orgId, id, updates);

  return c.json({ domain: updated });
});

// ── DELETE /api/email-domains/:id ─────────────────────────────────────────────

emailDomainsRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const row = await getEmailDomain(db, orgId, id);
  if (!row) return c.json({ error: 'Domain not found' }, 404);

  // Remove from Resend
  if (row.resendDomainId) {
    const apiKey = process.env['RESEND_API_KEY'];
    try {
      await fetch(`https://api.resend.com/domains/${row.resendDomainId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } catch {
      // Non-fatal
    }
  }

  await deleteEmailDomain(db, orgId, id);

  // Auto-promote the oldest remaining domain to primary if we removed the primary
  if (row.isPrimary) {
    await promoteOldestEmailDomain(db, orgId);
  }

  return c.json({ ok: true });
});
