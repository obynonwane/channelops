import { callerOf } from '../../lib/space-access.js';
import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin, requireOrgAdmin } from '../../middleware/space-access.js';
import { disconnectHandler } from './disconnect.js';
import { connectRocketchatServer } from '../../services/rocketchat-connector.js';
import {
  getPlatformConnection,
  getPlatformConnectionsByOrg,
  updatePlatformConnectionMeta,
} from '../../repositories/platform-connections.js';
import { newWebhookSecret } from '../../services/webhook-secret.js';
import { resolveMonitoringOrg } from '../../services/inbound-attribution.js';
import { ingestMessage } from '../../services/monitoring.js';
import { inboundWebhookUrl } from '../../lib/public-url.js';
import type { HonoEnv } from '../../hono-types.js';
import { publicConnection } from '../../lib/public-connection.js';

export const rocketchatRoute = new Hono<HonoEnv>();
const requireSecretAdmin = requireOrgAdmin('Only Org Owners and Org Admins can issue a new secret code');

const connectSchema = audienceRule(
  z.object({
    serverUrl: z.string().url('Must be a valid URL, e.g. https://chat.acmecorp.com'),
    botToken: z.string().min(1, 'Bot token is required'),
    userId: z.string().min(1, 'User ID is required'),
    channelId: z.string().min(1, 'Channel ID (room ID) is required'),
    channelName: z.string().min(1).max(200).default('general'),
    ...envAndAudienceFields,
  }),
);

rocketchatRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { serverUrl, botToken, userId, channelId, channelName, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();

  const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
  if (!add.ok) return c.json({ error: add.error }, add.status);

  try {
    const result = await connectRocketchatServer(db, {
      orgId,
      serverUrl,
      botToken,
      userId,
      channelId,
      channelName,
      ...add.placement,
      env,
    });
    return c.json(
      {
        connectionId: result.connectionId,
        channelId: result.channelId,
        serverVersion: result.serverVersion,
        webhookSecret: result.webhookSecret,
        webhookCallbackUrl: inboundWebhookUrl('rocketchat'),
        message: `Connected to Rocket.Chat ${result.serverVersion}.`,
      },
      201,
    );
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

rocketchatRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'rocketchat');
  return c.json({ connections: connections.map(publicConnection) });
});

rocketchatRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('rocketchat'));

// Existing connections made before webhook secrets, or a leaked secret: issue a new one. It is returned this once.
rocketchatRoute.post('/connections/:id/webhook-secret', orgContext, requireSecretAdmin, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connection = await getPlatformConnection(db, c.req.param('id'), orgId);
  if (!connection || connection.platform !== 'rocketchat') return c.json({ error: 'Connection not found' }, 404);
  const webhook = newWebhookSecret();
  const meta = { ...((connection.meta as Record<string, unknown> | null) ?? {}), webhookSecret: webhook.stored };
  await updatePlatformConnectionMeta(db, connection.id, orgId, meta);
  return c.json({ webhookSecret: webhook.secret });
});

/**
 * Inbound monitoring webhook — called by Rocket.Chat outgoing webhooks.
 * Set up in Rocket.Chat Admin Panel → Integrations → Outgoing WebHooks:
 *   URL: https://api.channelops.io/webhooks/rocketchat
 * Rocket.Chat sends the integration's token in the body; it must equal the secret ChannelOps showed when the connection was made.
 * Resolves false when the request does not carry a valid secret for a monitored channel.
 */
function parseRocketchatPayload(rawBody: string) {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return null;
  }
  const field = (key: string) => String(payload[key] ?? '');
  return {
    text: field('text'),
    channelId: field('channel_id'),
    userId: field('user_id'),
    msgId: field('message_id'),
    senderName: field('user_name'),
    secret: field('token'),
  };
}

export async function handleRocketchatInbound(rawBody: string): Promise<boolean> {
  const msg = parseRocketchatPayload(rawBody);
  if (!msg?.text || !msg.channelId) return true;

  const { getDb: getDbInner } = await import('../../database.js');
  const db = getDbInner();

  const orgId = await resolveMonitoringOrg(db, 'rocketchat', msg.channelId, msg.secret);
  if (!orgId) return false;

  await ingestMessage(db, {
    orgId,
    platform: 'rocketchat',
    externalChannelId: msg.channelId,
    externalMsgId: msg.msgId,
    senderId: msg.userId,
    senderName: msg.senderName,
    body: msg.text,
  });
  return true;
}
