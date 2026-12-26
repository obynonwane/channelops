import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { randomBytes } from 'crypto';
import { Queue } from 'bullmq';
import { safeFetch } from '../lib/safe-fetch.js';
import { getDb } from '../database.js';
import {
  createOutboundWebhook,
  createPendingWebhookDelivery,
  deleteOutboundWebhook,
  getOutboundWebhook,
  getWebhookDelivery,
  listOutboundWebhooksPage,
  listWebhookDeliveries,
  markOutboundWebhookTriggered,
} from '../repositories/outbound-webhooks.js';
import { orgContext } from '../middleware/org-context.js';
import { canManageSpace, callerOf, canSeeSpace, resolveAddSpace } from '../lib/space-access.js';
import { BAD_CURSOR_MESSAGE, pageQuery, readPage } from '../lib/paging.js';
import type { HonoEnv } from '../hono-types.js';

const webhookDeliveryQueue = new Queue('webhook-delivery', {
  connection: { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' },
});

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
  spaceId: z.string().uuid().optional(),
});

const anyone: typeof canManageSpace = async () => true;

const NO_ACCESS_TO_MANAGE = 'You do not have access to manage webhooks in that Space.';

/** A webhook of a Space the caller cannot see is not found; one they may see but not manage is forbidden. */
async function webhookAccess(c: Context<HonoEnv>, id: string, manage: boolean) {
  const db = getDb();
  const webhook = await getOutboundWebhook(db, c.get('orgId'), id);
  if (!webhook || !(await canSeeSpace(db, callerOf(c), webhook.spaceId)))
    return { error: c.json({ error: 'Not found' }, 404) };
  if (manage && !(await canManageSpace(db, c.get('userId'), c.get('orgRole'), webhook.spaceId))) {
    return { error: c.json({ error: NO_ACCESS_TO_MANAGE }, 403) };
  }
  return { webhook };
}

const listQuery = pageQuery.extend({ spaceId: z.string().uuid().optional() });

webhooksRoute.get('/', zValidator('query', listQuery), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const query = c.req.valid('query');
  const space = await resolveAddSpace(db, callerOf(c), query.spaceId, anyone);
  if ('error' in space) return c.json({ error: space.error }, space.status);
  const page = await readPage(query, 'time', (p) => listOutboundWebhooksPage(db, orgId, space.spaceId, p));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);

  return c.json({
    nextCursor: page.nextCursor,
    webhooks: page.items.map((w) => ({
      id: w.id,
      spaceId: w.spaceId,
      name: w.name,
      url: w.url,
      events: w.events,
      secret: `...${w.secret.slice(-4)}`,
      lastTriggeredAt: w.lastTriggeredAt?.toISOString() ?? null,
      createdAt: w.createdAt.toISOString(),
    })),
  });
});

webhooksRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const space = await resolveAddSpace(db, callerOf(c), body.spaceId, canManageSpace);
  if ('error' in space)
    return c.json({ error: space.status === 403 ? NO_ACCESS_TO_MANAGE : space.error }, space.status);

  const created = await createOutboundWebhook(db, {
    orgId,
    spaceId: space.spaceId,
    name: body.name,
    url: body.url,
    events: body.events,
    secret: body.secret ?? randomBytes(24).toString('hex'),
  });

  if (!created) return c.json({ error: 'Failed to create webhook' }, 500);

  return c.json({ webhook: { ...created, createdAt: created.createdAt.toISOString() } }, 201);
});

webhooksRoute.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const access = await webhookAccess(c, id, true);
  if ('error' in access) return access.error;

  const deleted = await deleteOutboundWebhook(getDb(), c.get('orgId'), id);

  if (!deleted) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});

webhooksRoute.post('/:id/test', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const access = await webhookAccess(c, id, true);
  if ('error' in access) return access.error;
  const { webhook } = access;

  const testPayload = {
    event: 'test',
    timestamp: new Date().toISOString(),
    data: { message: 'This is a test event from ChannelOps.' },
  };

  let deliveryStatus: 'ok' | 'error' = 'ok';
  let deliveryError: string | null = null;

  try {
    const res = await safeFetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ChannelOps-Signature': webhook.secret,
        'X-ChannelOps-Event': 'test',
      },
      body: JSON.stringify(testPayload),
      timeoutMs: 10_000,
    });
    if (!res.ok) {
      deliveryStatus = 'error';
      deliveryError = `Endpoint returned ${res.status}`;
    }
  } catch (err) {
    deliveryStatus = 'error';
    deliveryError = err instanceof Error ? err.message : String(err);
  }

  await markOutboundWebhookTriggered(db, orgId, id);

  return c.json({
    ok: deliveryStatus === 'ok',
    status: deliveryStatus,
    ...(deliveryError && { error: deliveryError }),
    sentTo: webhook.url,
  });
});

// GET /:id/deliveries — delivery log with pagination
webhooksRoute.get('/:id/deliveries', async (c) => {
  const orgId = c.get('orgId') as string;
  const id = c.req.param('id');
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 200);
  const offset = Number(c.req.query('offset') ?? 0);
  const db = getDb();

  const access = await webhookAccess(c, id, false);
  if ('error' in access) return access.error;

  const deliveries = await listWebhookDeliveries(db, orgId, id, limit, offset);

  return c.json({
    deliveries: deliveries.map((d) => ({
      id: d.id,
      eventType: d.eventType,
      status: d.status,
      attemptCount: d.attemptCount,
      responseStatus: d.responseStatus,
      responseMs: d.responseMs,
      error: d.error,
      createdAt: d.createdAt.toISOString(),
      deliveredAt: d.deliveredAt?.toISOString() ?? null,
      nextAttemptAt: d.nextAttemptAt?.toISOString() ?? null,
    })),
  });
});

// POST /deliveries/:deliveryId/resend — replay a delivery
webhooksRoute.post('/deliveries/:deliveryId/resend', async (c) => {
  const orgId = c.get('orgId') as string;
  const deliveryId = c.req.param('deliveryId');
  const db = getDb();

  const delivery = await getWebhookDelivery(db, orgId, deliveryId);

  if (!delivery) return c.json({ error: 'Not found' }, 404);
  const access = await webhookAccess(c, delivery.webhookId, true);
  if ('error' in access) return access.error;

  // Reset and re-enqueue as a new delivery record
  const fresh = await createPendingWebhookDelivery(db, {
    orgId,
    webhookId: delivery.webhookId,
    eventType: delivery.eventType,
    payload: delivery.payload as Record<string, unknown>,
  });

  if (!fresh) return c.json({ error: 'Failed to create delivery' }, 500);

  await webhookDeliveryQueue.add('deliver', { deliveryId: fresh.id }, { jobId: `${fresh.id}-attempt-1` });

  return c.json({ ok: true, newDeliveryId: fresh.id }, 202);
});
