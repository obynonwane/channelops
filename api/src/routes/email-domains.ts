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
import { domainChecks } from '../services/email-domain-checks.js';
import { orgContext } from '../middleware/org-context.js';
import { isOrgAdmin } from '../lib/space-access.js';
import {
  columnsFor,
  heldBy,
  NOT_REGISTERED,
  readDomain,
  registerDomain,
  removeDomain,
  verifyDomain,
} from '../services/email-domains.js';
import type { HonoEnv } from '../hono-types.js';

export const emailDomainsRoute = new Hono<HonoEnv>();

emailDomainsRoute.use(orgContext);

const ONLY_ORG_ADMINS = 'Only an Org Owner or Org Admin can add, verify, change or remove email domains.';

// Any member may read the list of names (the composer and a Space's sender choice need it); everything else is for org admins.
emailDomainsRoute.use(async (c, next) => {
  const listing = c.req.method === 'GET' && c.req.path.replace(/\/$/, '').endsWith('/email-domains');
  if (isOrgAdmin(c.get('orgRole')) || listing) return next();
  return c.json({ error: ONLY_ORG_ADMINS }, 403);
});

// ── GET /api/email-domains ────────────────────────────────────────────────────

emailDomainsRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  if (isOrgAdmin(c.get('orgRole'))) return c.json({ domains: await listEmailDomains(db, orgId) });

  const domains = await listEmailDomains(db, orgId);
  return c.json({
    domains: domains.map((d) => ({
      id: d.id,
      domain: d.domain,
      status: d.status,
      isPrimary: d.isPrimary,
      fromName: d.fromName,
      fromAddress: d.fromAddress,
    })),
  });
});

// ── POST /api/email-domains — register a new domain with the email provider ──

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

  let registered: Awaited<ReturnType<typeof registerDomain>>;
  try {
    registered = await registerDomain(domain, undefined, { tenant: orgId });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Failed to register the domain' }, 502);
  }

  const row = await createEmailDomain(db, {
    orgId,
    domain,
    ...columnsFor(registered.held),
    status: registered.domain.status,
    fromName: fromName ?? '',
    fromAddress: fromAddress ?? '',
    dnsRecords: registered.domain.records as unknown as Record<string, unknown>[],
    isPrimary,
  });

  return c.json({ domain: row }, 201);
});

// ── GET /api/email-domains/:id/dns — the records and status, from the provider ─

emailDomainsRoute.get('/:id/dns', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const row = await getEmailDomain(db, orgId, id);
  if (!row) return c.json({ error: 'Domain not found' }, 404);
  const held = heldBy(row);
  if (!held) return c.json({ error: NOT_REGISTERED }, 409);

  let found: Awaited<ReturnType<typeof readDomain>>;
  try {
    found = await readDomain(held);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Failed to fetch DNS status' }, 502);
  }

  const isVerified = found.status === 'verified';

  // Sync status back to DB
  if (found.status !== row.status || isVerified !== (row.status === 'verified')) {
    await saveEmailDomainChanges(db, orgId, id, {
      status: found.status,
      dnsRecords: found.records as unknown as Record<string, unknown>[],
      updatedAt: new Date(),
    });
  }

  return c.json({
    id: row.id,
    domain: row.domain,
    status: found.status,
    verified: isVerified,
    records: found.records,
    checks: await domainChecks(row.domain, found.records),
  });
});

// ── POST /api/email-domains/:id/verify — trigger re-verification ──────────────

emailDomainsRoute.post('/:id/verify', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const row = await getEmailDomain(db, orgId, id);
  if (!row) return c.json({ error: 'Domain not found' }, 404);
  const held = heldBy(row);
  if (!held) return c.json({ error: NOT_REGISTERED }, 409);

  let found: Awaited<ReturnType<typeof verifyDomain>>;
  try {
    found = await verifyDomain(held);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Verification check failed' }, 502);
  }

  await saveEmailDomainChanges(db, orgId, id, {
    status: found.status,
    dnsRecords: found.records as unknown as Record<string, unknown>[],
    updatedAt: new Date(),
  });

  return c.json({ id: row.id, domain: row.domain, status: found.status, verified: found.status === 'verified' });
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

  const held = heldBy(row);
  if (held) await removeDomain(held);
  if (row.replyProviderDomainId && row.receivingProvider) {
    await removeDomain({ provider: row.receivingProvider, providerDomainId: row.replyProviderDomainId });
  }

  await deleteEmailDomain(db, orgId, id);

  // Auto-promote the oldest remaining domain to primary if we removed the primary
  if (row.isPrimary) {
    await promoteOldestEmailDomain(db, orgId);
  }

  return c.json({ ok: true });
});
