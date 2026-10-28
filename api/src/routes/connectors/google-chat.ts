import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { addGoogleChatWebhook } from '../../services/google-chat-connector.js';
import { getPlatformConnectionsByOrg, deletePlatformConnection } from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';

export const googleChatRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  webhookUrl: z.string().url(),
  spaceName: z.string().min(1).max(200),
});

googleChatRoute.post('/connect', orgContext, zValidator('json', connectSchema), async c => {
  const orgId = c.get('orgId');
  const { webhookUrl, spaceName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await addGoogleChatWebhook(db, { orgId, webhookUrl, spaceName });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

googleChatRoute.get('/connections', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'google_chat');
  return c.json({ connections });
});

googleChatRoute.delete('/connections/:id', orgContext, async c => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});
