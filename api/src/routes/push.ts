import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { pushSubscriptions } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const pushRoute = new Hono<HonoEnv>();

// All push routes require org auth
pushRoute.use(orgContext);

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});

// POST /api/push/subscribe — save or update a browser push subscription
pushRoute.post('/subscribe', zValidator('json', subscribeSchema), async (c) => {
  const orgId = c.get('orgId') as string;
  const userId = c.get('userId') as string;
  const body = c.req.valid('json');
  const ua = c.req.header('User-Agent') ?? null;
  const db = getDb();

  await db
    .insert(pushSubscriptions)
    .values({
      orgId,
      userId,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent: ua,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent: ua },
    });

  return c.json({ ok: true });
});

// DELETE /api/push/subscribe — unsubscribe this endpoint
pushRoute.delete('/subscribe', zValidator('json', z.object({ endpoint: z.string() })), async (c) => {
  const userId = c.get('userId') as string;
  const { endpoint } = c.req.valid('json');
  const db = getDb();
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
  return c.json({ ok: true });
});

// GET /api/push/vapid-public-key — client needs this to subscribe
pushRoute.get('/vapid-public-key', (c) => {
  const key = process.env['VAPID_PUBLIC_KEY'];
  if (!key) return c.json({ error: 'Push notifications not configured' }, 503);
  return c.json({ publicKey: key });
});
