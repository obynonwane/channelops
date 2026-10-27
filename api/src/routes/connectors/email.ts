import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import {
  createPlatformConnection,
  getPlatformConnection,
  getPlatformConnectionsByOrg,
} from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';

export const emailRoute = new Hono<HonoEnv>();

emailRoute.use(orgContext);

const connectSchema = z.object({
  domain: z.string().min(1),
  fromName: z.string().min(1),
  fromEmail: z.string().email(),
});

emailRoute.get('/connections', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'email');
  return c.json({ connections });
});

emailRoute.post('/connect', zValidator('json', connectSchema), async c => {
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

  return c.json({ connectionId: connection.id, connection }, 201);
});

emailRoute.get('/connections/:id/dns', async c => {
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

emailRoute.post('/connections/:id/verify', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, id, orgId);
  if (!connection) return c.json({ error: 'Not found' }, 404);

  return c.json({
    verified: false,
    message: 'DNS changes can take up to 48 hours to propagate. Check again shortly.',
    records: [
      { type: 'TXT', name: 'resend._domainkey', verified: false },
      { type: 'TXT', name: '@', verified: false },
      { type: 'TXT', name: '_dmarc', verified: false },
      { type: 'MX',  name: '@', verified: false },
    ],
  });
});
