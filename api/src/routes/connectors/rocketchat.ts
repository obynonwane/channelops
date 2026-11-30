import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { connectRocketchatServer } from '../../services/rocketchat-connector.js';
import { getPlatformConnectionsByOrg, deletePlatformConnection } from '../../repositories/platform-connections.js';
import { findMonitoredChannelsAcrossOrgs } from '../../repositories/channels.js';
import { ingestMessage } from '../../services/monitoring.js';
import type { HonoEnv } from '../../hono-types.js';

export const rocketchatRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  serverUrl: z.string().url('Must be a valid URL, e.g. https://chat.acmecorp.com'),
  botToken: z.string().min(1, 'Bot token is required'),
  userId: z.string().min(1, 'User ID is required'),
  channelId: z.string().min(1, 'Channel ID (room ID) is required'),
  channelName: z.string().min(1).max(200).default('general'),
});

rocketchatRoute.post('/connect', orgContext, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { serverUrl, botToken, userId, channelId, channelName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await connectRocketchatServer(db, { orgId, serverUrl, botToken, userId, channelId, channelName });
    return c.json(
      {
        connectionId: result.connectionId,
        channelId: result.channelId,
        serverVersion: result.serverVersion,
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
  return c.json({ connections });
});

rocketchatRoute.delete('/connections/:id', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});

/**
 * Inbound monitoring webhook — called by Rocket.Chat outgoing webhooks.
 * Set up in Rocket.Chat Admin Panel → Integrations → Outgoing WebHooks:
 *   URL: https://api.channelops.io/webhooks/rocketchat
 */
export async function handleRocketchatInbound(rawBody: string): Promise<void> {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return;
  }

  const text = String(payload['text'] ?? '');
  const channelId = String(payload['channel_id'] ?? '');
  const userId = String(payload['user_id'] ?? '');
  const msgId = String(payload['message_id'] ?? '');
  const senderName = String(payload['user_name'] ?? '');

  if (!text || !channelId) return;

  const { getDb: getDbInner } = await import('../../database.js');
  const db = getDbInner();

  // The channel the message names says whose it is. Act only when exactly one organisation monitors it: a channel nobody
  // monitors is ignored, and a channel two organisations claim cannot be attributed safely, so it is dropped too.
  const owners = await findMonitoredChannelsAcrossOrgs(db, 'rocketchat', channelId);
  if (owners.length !== 1 || !owners[0]) {
    if (owners.length > 1)
      console.warn('[webhooks/rocketchat] channel monitored by more than one organisation; message dropped');
    return;
  }

  await ingestMessage(db, {
    orgId: owners[0].orgId,
    platform: 'rocketchat',
    externalChannelId: channelId,
    externalMsgId: msgId,
    senderId: userId,
    senderName,
    body: text,
  });
}
