import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { addTeamsChannel } from '../../services/teams-connector.js';
import { getPlatformConnectionsByOrg, deletePlatformConnection } from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';

export const teamsRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  webhookUrl: z.string().url(),
  channelName: z.string().min(1).max(200),
});

// Connect a Teams channel via incoming webhook URL.
teamsRoute.post('/connect', orgContext, zValidator('json', connectSchema), async c => {
  const orgId = c.get('orgId');
  const { webhookUrl, channelName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await addTeamsChannel(db, { orgId, webhookUrl, channelName });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// List connected Teams channels.
teamsRoute.get('/connections', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'teams');
  return c.json({ connections });
});

teamsRoute.delete('/connections/:id', orgContext, async c => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});
