import { callerOf } from '../../lib/space-access.js';
import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin, requireOrgAdmin } from '../../middleware/space-access.js';
import { disconnectHandler } from './disconnect.js';
import { connectMattermostServer } from '../../services/mattermost-connector.js';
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

export const mattermostRoute = new Hono<HonoEnv>();
const requireSecretAdmin = requireOrgAdmin('Only Org Owners and Org Admins can issue a new secret code');

const connectSchema = audienceRule(
  z.object({
    serverUrl: z.string().url('Must be a valid URL, e.g. https://chat.acmecorp.com'),
    botToken: z.string().min(1, 'Bot token is required'),
    channelId: z.string().min(1, 'Channel ID is required'),
    channelName: z.string().min(1).max(200).default('General'),
    ...envAndAudienceFields,
  }),
);

mattermostRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { serverUrl, botToken, channelId, channelName, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();

  const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
  if (!add.ok) return c.json({ error: add.error }, add.status);

  try {
    const result = await connectMattermostServer(db, {
      orgId,
      serverUrl,
      botToken,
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
        webhookCallbackUrl: inboundWebhookUrl('mattermost'),
        message: `Connected to Mattermost ${result.serverVersion}.`,
      },
      201,
    );
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

mattermostRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'mattermost');
  return c.json({ connections: connections.map(publicConnection) });
});

mattermostRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('mattermost'));

// Existing connections made before webhook secrets, or a leaked secret: issue a new one. It is returned this once.
mattermostRoute.post('/connections/:id/webhook-secret', orgContext, requireSecretAdmin, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connection = await getPlatformConnection(db, c.req.param('id'), orgId);
  if (!connection || connection.platform !== 'mattermost') return c.json({ error: 'Connection not found' }, 404);
  const webhook = newWebhookSecret();
  const meta = { ...((connection.meta as Record<string, unknown> | null) ?? {}), webhookSecret: webhook.stored };
  await updatePlatformConnectionMeta(db, connection.id, orgId, meta);
  return c.json({ webhookSecret: webhook.secret });
});

/**
 * Inbound monitoring webhook — called by Mattermost outgoing webhooks when
 * new messages are posted in monitored channels. This is the firewall-safe
 * alternative to polling: Mattermost's server POSTs to us.
 *
 * Set up in Mattermost Admin Console → Integrations → Outgoing Webhooks:
 *   Callback URL: https://api.channelops.io/webhooks/mattermost
 * Mattermost sends the webhook's token in the body; it must equal the secret ChannelOps showed when the connection was made.
 * Resolves false when the request does not carry a valid secret for a monitored channel.
 */
export async function handleMattermostInbound(rawBody: string): Promise<boolean> {
  // Mattermost outgoing webhooks send application/x-www-form-urlencoded
  const params = new URLSearchParams(rawBody);
  const text = params.get('text') ?? '';
  const channelId = params.get('channel_id') ?? '';
  const userId = params.get('user_id') ?? '';
  const postId = params.get('post_id') ?? '';
  const secret = params.get('token') ?? '';

  if (!text || !channelId) return true;

  const { getDb: getDbInner } = await import('../../database.js');
  const db = getDbInner();

  const orgId = await resolveMonitoringOrg(db, 'mattermost', channelId, secret);
  if (!orgId) return false;

  await ingestMessage(db, {
    orgId,
    platform: 'mattermost',
    externalChannelId: channelId,
    externalMsgId: postId,
    senderId: userId,
    body: text,
  });
  return true;
}
