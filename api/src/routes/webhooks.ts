import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { getDb } from '../database.js';
import { outboundWebhooks } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const webhooksRoute = new Hono<HonoEnv>();

webhooksRoute.use(orgContext);

const VALID_EVENTS = [
  'announcement.sent',
  'announcement.failed',
  'announcement.approved',
  'ack.received',
  'reminder.fired',
  'channel.disconnected',
] as const;

const createSchema = z.object({
  name: z.string().min(1).max(100),
  url: z.string().url(),
  events: z.array(z.enum(VALID_EVENTS)).min(1),
  secret: z.string().optional(),
});

webhooksRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const rows = await db
    .select()
    .from(outboundWebhooks)
    .where(eq(outboundWebhooks.orgId, orgId))
    .orderBy(outboundWebhooks.createdAt);

  return c.json({
    webhooks: rows.map(w => ({
      id: w.id,
      name: w.name,
      url: w.url,
      events: w.events,
      secret: `...${w.secret.slice(-4)}`,
      lastTriggeredAt: w.lastTriggeredAt?.toISOString() ?? null,
      createdAt: w.createdAt.toISOString(),
    })),
  });
});

webhooksRoute.post('/', zValidator('json', createSchema), async c => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const [created] = await db.insert(outboundWebhooks).values({
    orgId,
    name: body.name,
    url: body.url,
    events: body.events,
    secret: body.secret ?? randomBytes(24).toString('hex'),
  }).returning();

  if (!created) return c.json({ error: 'Failed to create webhook' }, 500);

  return c.json({ webhook: { ...created, createdAt: created.createdAt.toISOString() } }, 201);
});

webhooksRoute.delete('/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await db
    .delete(outboundWebhooks)
    .where(and(eq(outboundWebhooks.id, id), eq(outboundWebhooks.orgId, orgId)))
    .returning();

  if (deleted.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});

webhooksRoute.post('/:id/test', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const [webhook] = await db
    .select()
    .from(outboundWebhooks)
    .where(and(eq(outboundWebhooks.id, id), eq(outboundWebhooks.orgId, orgId)));

  if (!webhook) return c.json({ error: 'Not found' }, 404);

  const testPayload = {
    event: 'test',
    timestamp: new Date().toISOString(),
    data: { message: 'This is a test event from ChannelOps.' },
  };

  let deliveryStatus: 'ok' | 'error' = 'ok';
  let deliveryError: string | null = null;

  try {
    const res = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ChannelOps-Signature': webhook.secret,
        'X-ChannelOps-Event': 'test',
      },
      body: JSON.stringify(testPayload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      deliveryStatus = 'error';
      deliveryError = `Endpoint returned ${res.status}`;
    }
  } catch (err) {
    deliveryStatus = 'error';
    deliveryError = err instanceof Error ? err.message : String(err);
  }

  await db
    .update(outboundWebhooks)
    .set({ lastTriggeredAt: new Date() })
    .where(eq(outboundWebhooks.id, id));

  return c.json({
    ok: deliveryStatus === 'ok',
    status: deliveryStatus,
    ...(deliveryError && { error: deliveryError }),
    sentTo: webhook.url,
  });
});
