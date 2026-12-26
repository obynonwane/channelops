import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import dns from 'node:dns/promises';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import {
  createPlatformConnection,
  getPlatformConnection,
  getPlatformConnectionsByOrg,
  updatePlatformConnectionMeta,
} from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';
import { publicConnection } from '../../lib/public-connection.js';
import { disconnectHandler } from './disconnect.js';

export const emailRoute = new Hono<HonoEnv>();

emailRoute.use(orgContext);

const connectSchema = z.object({
  domain: z.string().min(1),
  fromName: z.string().min(1),
  fromEmail: z.string().email(),
});

emailRoute.get('/connections', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'email');
  return c.json({ connections: connections.map(publicConnection) });
});

emailRoute.post('/connect', requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { domain, fromName, fromEmail } = c.req.valid('json');
  const db = getDb();

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'email',
    name: domain,
    status: 'pending',
    meta: { domain, fromName, fromEmail, dnsVerified: false },
  });

  return c.json({ connectionId: connection.id, connection: publicConnection(connection) }, 201);
});

emailRoute.get('/connections/:id/dns', requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, id, orgId);
  if (!connection) return c.json({ error: 'Not found' }, 404);

  const meta = connection.meta as Record<string, string> | null;
  const domain = meta?.['domain'] ?? 'yourdomain.com';

  return c.json({
    records: [
      {
        type: 'TXT',
        name: `@`,
        value: `v=spf1 include:_spf.resend.com ~all`,
        purpose: 'SPF — authorises Resend to send on your behalf',
        verified: false,
      },
      {
        type: 'TXT',
        name: `resend._domainkey`,
        value: `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQ...`,
        purpose: 'DKIM — cryptographic signature for deliverability',
        verified: false,
      },
      {
        type: 'TXT',
        name: `_dmarc`,
        value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
        purpose: 'DMARC — policy for failed SPF/DKIM',
        verified: false,
      },
      {
        type: 'MX',
        name: `@`,
        value: `feedback-smtp.resend.com`,
        purpose: 'MX — bounce and complaint feedback loop',
        verified: false,
      },
    ],
  });
});

emailRoute.post('/connections/:id/verify', requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, id, orgId);
  if (!connection) return c.json({ error: 'Not found' }, 404);

  const meta = connection.meta as Record<string, string | boolean> | null;
  const domain = String(meta?.['domain'] ?? '');

  // Attempt real DNS checks for each required record
  type DnsRecord = { type: string; name: string; verified: boolean };
  const records: DnsRecord[] = [];
  let allVerified = false;

  if (domain) {
    // SPF — TXT record at @
    let spfVerified = false;
    try {
      const txtRecords = await dns.resolveTxt(domain);
      spfVerified = txtRecords.some((r) => r.join('').includes('include:_spf.resend.com'));
    } catch {
      /* DNS lookup failed — record not found */
    }
    records.push({ type: 'TXT', name: '@', verified: spfVerified });

    // DKIM — TXT record at resend._domainkey
    let dkimVerified = false;
    try {
      await dns.resolveTxt(`resend._domainkey.${domain}`);
      dkimVerified = true;
    } catch {
      /* not found */
    }
    records.push({ type: 'TXT', name: 'resend._domainkey', verified: dkimVerified });

    // DMARC — TXT record at _dmarc
    let dmarcVerified = false;
    try {
      const dmarcRecords = await dns.resolveTxt(`_dmarc.${domain}`);
      dmarcVerified = dmarcRecords.some((r) => r.join('').includes('v=DMARC1'));
    } catch {
      /* not found */
    }
    records.push({ type: 'TXT', name: '_dmarc', verified: dmarcVerified });

    // MX — feedback-smtp.resend.com
    let mxVerified = false;
    try {
      const mxRecords = await dns.resolveMx(domain);
      mxVerified = mxRecords.some((r) => r.exchange.includes('resend.com'));
    } catch {
      /* not found */
    }
    records.push({ type: 'MX', name: '@', verified: mxVerified });

    allVerified = records.every((r) => r.verified);

    if (allVerified && !meta?.['dnsVerified']) {
      // Persist the verified state so sends can proceed
      const updatedMeta = { ...(meta as Record<string, unknown>), dnsVerified: true };
      await updatePlatformConnectionMeta(db, id, orgId, updatedMeta);
    }
  } else {
    records.push(
      { type: 'TXT', name: '@', verified: false },
      { type: 'TXT', name: 'resend._domainkey', verified: false },
      { type: 'TXT', name: '_dmarc', verified: false },
      { type: 'MX', name: '@', verified: false },
    );
  }

  return c.json({
    verified: allVerified,
    message: allVerified
      ? 'All DNS records verified. Custom domain sends are enabled.'
      : 'Some DNS records are missing or not yet propagated. Check again in a few minutes.',
    records,
  });
});

emailRoute.delete('/connections/:id', requireConnectorAdmin, disconnectHandler('email'));
