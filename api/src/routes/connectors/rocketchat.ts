import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { addRocketchatWebhook } from '../../services/rocketchat-connector.js';
import { getPlatformConnectionsByOrg } from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';

export const rocketchatRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  webhookUrl: z.string().url(),
  channelName: z.string().min(1).max(200),
});

rocketchatRoute.post('/connect', orgContext, zValidator('json', connectSchema), async c => {
  const orgId = c.get('orgId');
  const { webhookUrl, channelName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await addRocketchatWebhook(db, { orgId, webhookUrl, channelName });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

rocketchatRoute.get('/connections', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'rocketchat');
  return c.json({ connections });
});
