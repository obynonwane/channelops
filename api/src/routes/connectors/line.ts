import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import crypto from 'node:crypto';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { connectLineChannel } from '../../services/line-connector.js';
import { getPlatformConnectionsByOrg, deletePlatformConnection } from '../../repositories/platform-connections.js';
import { platformConnections } from '../../db/index.js';
import { eq } from 'drizzle-orm';
import { ingestMessage } from '../../services/monitoring.js';
import type { HonoEnv } from '../../hono-types.js';
import { decryptSecret } from '../../lib/secrets.js';

export const lineRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  channelAccessToken: z.string().min(1),
  channelName: z.string().min(1),
  chatId: z.string().min(1),
});

lineRoute.post('/connect', orgContext, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { channelAccessToken, channelName, chatId } = c.req.valid('json');
  const db = getDb();
  try {
    const result = await connectLineChannel(db, { orgId, channelAccessToken, channelName, chatId });
    return c.json(
      {
        connectionId: result.connectionId,
        channelId: result.channelId,
        webhookRegistered: result.webhookRegistered,
        message: result.webhookRegistered
          ? 'Connected and webhook registered with LINE.'
          : 'Connected. Set APP_URL in the environment to enable auto webhook registration.',
      },
      201,
    );
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

lineRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'line');
  return c.json({ connections });
});

lineRoute.delete('/connections/:id', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});

// LINE webhook — public, no auth
lineRoute.post('/webhook', async (c) => {
  const channelSecret = process.env['LINE_CHANNEL_SECRET'];
  const rawBody = await c.req.text();

  if (channelSecret) {
    const sig = c.req.header('x-line-signature') ?? '';
    const expected = crypto.createHmac('sha256', channelSecret).update(rawBody).digest('base64');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return c.json({ error: 'Invalid signature' }, 401);
    }
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const events = payload['events'] as Array<Record<string, unknown>> | undefined;
  if (!events?.length) return c.json({ ok: true });

  const db = getDb();
  const allConns = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'line'),
  });

  for (const event of events) {
    const source = event['source'] as Record<string, unknown> | undefined;
    const chatId = String(source?.['groupId'] ?? source?.['roomId'] ?? source?.['userId'] ?? '');
    const userId = String(source?.['userId'] ?? '');
    const msgId = String(event['webhookEventId'] ?? '');

    if (event['type'] === 'message') {
      const msg = event['message'] as Record<string, unknown> | undefined;
      if (msg?.['type'] !== 'text') continue;
      const text = String(msg?.['text'] ?? '');

      for (const conn of allConns) {
        await ingestMessage(db, {
          orgId: conn.orgId,
          platform: 'line',
          externalChannelId: chatId,
          externalMsgId: msgId,
          senderId: userId,
          body: text,
        });
        break;
      }
    } else if (event['type'] === 'postback') {
      // Postback events from ack buttons — route to monitoring as a confirmation signal
      const postback = event['postback'] as Record<string, unknown> | undefined;
      const data = String(postback?.['data'] ?? '');
      if (!data) continue;

      for (const conn of allConns) {
        await ingestMessage(db, {
          orgId: conn.orgId,
          platform: 'line',
          externalChannelId: chatId,
          externalMsgId: msgId,
          senderId: userId,
          body: `[postback] ${data}`,
        });
        break;
      }
    }
  }

  return c.json({ ok: true });
});
