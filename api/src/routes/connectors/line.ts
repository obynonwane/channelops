import { callerOf } from '../../lib/space-access.js';
import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import crypto from 'node:crypto';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { disconnectHandler } from './disconnect.js';
import { connectLineChannel } from '../../services/line-connector.js';
import { getPlatformConnectionsByOrg } from '../../repositories/platform-connections.js';
import { findMonitoredChannelsAcrossOrgs } from '../../repositories/channels.js';
import { ingestMessage } from '../../services/monitoring.js';
import type { HonoEnv } from '../../hono-types.js';
import { decryptSecret } from '../../lib/secrets.js';
import { publicConnection } from '../../lib/public-connection.js';

export const lineRoute = new Hono<HonoEnv>();

const connectSchema = audienceRule(
  z.object({
    channelAccessToken: z.string().min(1),
    channelName: z.string().min(1),
    chatId: z.string().min(1),
    ...envAndAudienceFields,
  }),
);

lineRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { channelAccessToken, channelName, chatId, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();
  const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
  if (!add.ok) return c.json({ error: add.error }, add.status);

  try {
    const result = await connectLineChannel(db, {
      orgId,
      channelAccessToken,
      channelName,
      chatId,
      ...add.placement,
      env,
    });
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
  return c.json({ connections: connections.map(publicConnection) });
});

lineRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('line'));

async function ingestForOwner(
  db: ReturnType<typeof getDb>,
  chatId: string,
  msgId: string,
  senderId: string,
  body: string,
) {
  const owners = await findMonitoredChannelsAcrossOrgs(db, 'line', chatId);
  const orgIds = new Set(owners.map((o) => o.orgId));
  const [orgId] = orgIds;
  if (orgIds.size !== 1 || !orgId) return;
  await ingestMessage(db, { orgId, platform: 'line', externalChannelId: chatId, externalMsgId: msgId, senderId, body });
}

// LINE webhook — public, signed with the channel secret
lineRoute.post('/webhook', async (c) => {
  const channelSecret = process.env['LINE_CHANNEL_SECRET'];
  const rawBody = await c.req.text();

  if (!channelSecret) return c.json({ error: 'LINE webhook is not configured' }, 503);
  const sig = c.req.header('x-line-signature') ?? '';
  const expected = crypto.createHmac('sha256', channelSecret).update(rawBody).digest('base64');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return c.json({ error: 'Invalid signature' }, 401);
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const events = payload['events'] as Array<Record<string, unknown>> | undefined;
  if (!events?.length) return c.json({ ok: true });

  const db = getDb();

  for (const event of events) {
    const source = event['source'] as Record<string, unknown> | undefined;
    const chatId = String(source?.['groupId'] ?? source?.['roomId'] ?? source?.['userId'] ?? '');
    const userId = String(source?.['userId'] ?? '');
    const msgId = String(event['webhookEventId'] ?? '');

    if (event['type'] === 'message') {
      const msg = event['message'] as Record<string, unknown> | undefined;
      if (msg?.['type'] !== 'text') continue;
      const text = String(msg?.['text'] ?? '');

      await ingestForOwner(db, chatId, msgId, userId, text);
    } else if (event['type'] === 'postback') {
      // Postback events from ack buttons — route to monitoring as a confirmation signal
      const postback = event['postback'] as Record<string, unknown> | undefined;
      const data = String(postback?.['data'] ?? '');
      if (!data) continue;

      await ingestForOwner(db, chatId, msgId, userId, `[postback] ${data}`);
    }
  }

  return c.json({ ok: true });
});
