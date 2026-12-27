import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { dnsGuide } from '../../services/email-domains.js';
import type { DnsCheck } from '../../services/email-providers/provider.js';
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
    records: dnsGuide()
      .records(domain)
      .map((record) => ({ ...record, verified: false })),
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

  let records: DnsCheck[] = [];
  let allVerified = false;

  if (domain) {
    records = await dnsGuide().check(domain);
    allVerified = records.every((r) => r.verified);

    if (allVerified && !meta?.['dnsVerified']) {
      // Persist the verified state so sends can proceed
      const updatedMeta = { ...(meta as Record<string, unknown>), dnsVerified: true };
      await updatePlatformConnectionMeta(db, id, orgId, updatedMeta);
    }
  } else {
    records = dnsGuide()
      .records('')
      .map(({ type, name }) => ({ type, name, verified: false }));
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
