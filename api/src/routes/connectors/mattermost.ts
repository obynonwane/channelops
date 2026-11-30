import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { connectMattermostServer } from '../../services/mattermost-connector.js';
import { getPlatformConnectionsByOrg, deletePlatformConnection } from '../../repositories/platform-connections.js';
import { ingestMessage } from '../../services/monitoring.js';
import { platformConnections } from '../../db/index.js';
import { eq } from 'drizzle-orm';
import type { HonoEnv } from '../../hono-types.js';

export const mattermostRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  serverUrl: z.string().url('Must be a valid URL, e.g. https://chat.acmecorp.com'),
  botToken: z.string().min(1, 'Bot token is required'),
  channelId: z.string().min(1, 'Channel ID is required'),
  channelName: z.string().min(1).max(200).default('General'),
});

mattermostRoute.post('/connect', orgContext, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { serverUrl, botToken, channelId, channelName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await connectMattermostServer(db, { orgId, serverUrl, botToken, channelId, channelName });
    return c.json(
      {
        connectionId: result.connectionId,
        channelId: result.channelId,
        serverVersion: result.serverVersion,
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
  return c.json({ connections });
});

mattermostRoute.delete('/connections/:id', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});

/**
 * Inbound monitoring webhook — called by Mattermost outgoing webhooks when
 * new messages are posted in monitored channels. This is the firewall-safe
 * alternative to polling: Mattermost's server POSTs to us.
 *
 * Set up in Mattermost Admin Console → Integrations → Outgoing Webhooks:
 *   Callback URL: https://api.channelops.io/webhooks/mattermost
 */
export async function handleMattermostInbound(rawBody: string): Promise<void> {
  // Mattermost outgoing webhooks send application/x-www-form-urlencoded
  const params = new URLSearchParams(rawBody);
  const text = params.get('text') ?? '';
  const channelId = params.get('channel_id') ?? '';
  const userId = params.get('user_id') ?? '';
  const teamId = params.get('team_id') ?? '';
  const postId = params.get('post_id') ?? '';

  if (!text || !channelId) return;

  const { getDb: getDbInner } = await import('../../database.js');
  const db = getDbInner();

  const conns = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'mattermost'),
  });

  // Match connection by team_id stored in meta (if available) or fall back to first matching org
  const match =
    conns.find((conn) => {
      const meta = conn.meta as Record<string, string> | null;
      return !meta?.['teamId'] || meta['teamId'] === teamId;
    }) ?? conns[0];

  if (!match) return;

  await ingestMessage(db, {
    orgId: match.orgId,
    platform: 'mattermost',
    externalChannelId: channelId,
    externalMsgId: postId,
    senderId: userId,
    body: text,
  });
}
