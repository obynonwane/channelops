import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import crypto from 'node:crypto';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { connectViberBot, disconnectViberConnection } from '../../services/viber-connector.js';
import {
  getPlatformConnectionsByOrg,
  listConnectionsForPlatformAcrossOrgs,
} from '../../repositories/platform-connections.js';
import { ingestMessage } from '../../services/monitoring.js';
import type { HonoEnv } from '../../hono-types.js';
import { decryptSecret } from '../../lib/secrets.js';
import { publicConnection } from '../../lib/public-connection.js';

export const viberRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  botToken: z.string().min(1),
  botName: z.string().min(1),
});

viberRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { botToken, botName } = c.req.valid('json');
  const db = getDb();
  try {
    const result = await connectViberBot(db, { orgId, botToken, botName });
    return c.json(
      {
        connectionId: result.connectionId,
        webhookRegistered: result.webhookRegistered,
        message: result.webhookRegistered
          ? 'Connected and webhook registered.'
          : 'Connected. Set APP_URL in the environment to enable auto webhook registration.',
      },
      201,
    );
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

viberRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'viber');
  return c.json({ connections: connections.map(publicConnection) });
});

viberRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, async (c) => {
  const result = await disconnectViberConnection(getDb(), c.get('orgId'), c.req.param('id') ?? '');
  if (result === 'not_found') return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true, ...result });
});

// Viber webhook — public, no auth
viberRoute.post('/webhook', async (c) => {
  const rawBody = await c.req.text();
  const sig = c.req.header('x-viber-content-signature') ?? '';

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  if (payload['event'] !== 'message') return c.json({ ok: true });

  const sender = payload['sender'] as Record<string, unknown> | undefined;
  const msg = payload['message'] as Record<string, unknown> | undefined;
  if (msg?.['type'] !== 'text') return c.json({ ok: true });

  const text = String(msg?.['text'] ?? '');
  const senderId = String(sender?.['id'] ?? '');
  const senderName = String(sender?.['name'] ?? '');
  const msgToken = String(payload['message_token'] ?? '');

  const db = getDb();
  const allConns = await listConnectionsForPlatformAcrossOrgs(db, 'viber');

  for (const conn of allConns) {
    const meta = conn.meta as Record<string, string> | null;
    if (!meta?.['token']) continue;

    // Verify signature with this connection's bot token
    try {
      const token = decryptSecret(meta['token']);
      const expected = crypto.createHmac('sha256', token).update(rawBody).digest('hex');
      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) continue;
    } catch {
      continue;
    }

    await ingestMessage(db, {
      orgId: conn.orgId,
      platform: 'viber',
      externalChannelId: senderId,
      externalMsgId: msgToken,
      senderId,
      senderName,
      body: text,
    });
    break;
  }

  return c.json({ ok: true });
});
