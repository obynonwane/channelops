import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { randomBytes, timingSafeEqual } from 'crypto';
import { safeFetch } from '../lib/safe-fetch.js';
import { getDb } from '../database.js';
import {
  createAgentTrigger,
  deleteAgentTrigger,
  findAgentTriggerByIdAcrossOrgs,
  getAgentTrigger,
  listAgentTriggers,
  markAgentTriggerFired,
  setAgentTriggerWebhookUrl,
  updateAgentTrigger,
} from '../repositories/agent-trigger-rules.js';
import { orgContext } from '../middleware/org-context.js';
import { checkFeature } from '../middleware/plan-limits.js';
import type { HonoEnv } from '../hono-types.js';
import { Queue } from 'bullmq';

export const agentTriggersRoute = new Hono<HonoEnv>();

const APP_URL = process.env['APP_URL'] ?? 'https://app.channelops.io';
const autopilotQueue = new Queue('autopilot-draft', {
  connection: { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' },
});

// ── Public webhook fire endpoint (no orgContext — identified by trigger ID + secret) ─
agentTriggersRoute.post('/webhook/:id', async (c) => {
  const triggerId = c.req.param('id');
  const db = getDb();

  const trigger = await findAgentTriggerByIdAcrossOrgs(db, triggerId);
  if (!trigger) return c.json({ error: 'Not found' }, 404);

  // Validate secret via header
  const incomingSecret = c.req.header('X-ChannelOps-Secret') ?? '';
  try {
    const match = timingSafeEqual(Buffer.from(incomingSecret), Buffer.from(trigger.webhookSecret));
    if (!match) return c.json({ error: 'Invalid secret' }, 401);
  } catch {
    return c.json({ error: 'Invalid secret' }, 401);
  }

  const payload = await c.req.json().catch(() => ({}));

  const job = await autopilotQueue.add('draft', { triggerId, payload });

  await markAgentTriggerFired(db, trigger.orgId, triggerId);
  return c.json({ queued: true, jobId: job.id });
});

agentTriggersRoute.use(orgContext);

const createSchema = z.object({
  name: z.string().min(1).max(100),
  source: z.enum(['pagerduty', 'incident_io', 'datadog', 'grafana', 'github', 'webhook']),
  spaceId: z.string().uuid(),
  autoApprove: z.boolean().default(false),
  webhookSecret: z.string().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  autoApprove: z.boolean().optional(),
});

agentTriggersRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const rows = await listAgentTriggers(db, orgId);
  return c.json({
    triggers: rows.map((t) => ({
      id: t.id,
      name: t.name,
      source: t.source,
      spaceId: t.spaceId,
      webhookUrl: t.webhookUrl,
      webhookSecret: `...${t.webhookSecret.slice(-4)}`,
      autoApprove: t.autoApprove,
      lastFiredAt: t.lastFiredAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
    })),
  });
});

agentTriggersRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  try {
    await checkFeature(db, orgId, 'agent_triggers');
  } catch (err) {
    return c.json({ error: String(err) }, 402);
  }

  const secret = body.webhookSecret ?? randomBytes(24).toString('hex');

  // We'll set webhook_url after insert (needs id).
  const created = await createAgentTrigger(db, orgId, {
    spaceId: body.spaceId,
    name: body.name,
    source: body.source,
    autoApprove: body.autoApprove,
    webhookUrl: 'pending',
    webhookSecret: secret,
  });
  if (!created) return c.json({ error: 'Failed to create trigger' }, 500);

  const webhookUrl = `${APP_URL}/api/agent-triggers/webhook/${created.id}`;
  const updated = await setAgentTriggerWebhookUrl(db, orgId, created.id, webhookUrl);
  if (!updated) return c.json({ error: 'Failed to update trigger URL' }, 500);

  return c.json(
    {
      trigger: {
        id: updated.id,
        name: updated.name,
        source: updated.source,
        spaceId: updated.spaceId,
        webhookUrl: updated.webhookUrl,
        autoApprove: updated.autoApprove,
        lastFiredAt: null,
        createdAt: updated.createdAt.toISOString(),
      },
      webhookUrl: updated.webhookUrl,
    },
    201,
  );
});

agentTriggersRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const updated = await updateAgentTrigger(db, orgId, id, {
    ...(body.name !== undefined && { name: body.name }),
    ...(body.autoApprove !== undefined && { autoApprove: body.autoApprove }),
  });
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ trigger: updated });
});

agentTriggersRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await deleteAgentTrigger(db, orgId, id);

  if (!deleted) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});

agentTriggersRoute.post('/:id/test', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const trigger = await getAgentTrigger(db, orgId, id);

  if (!trigger) return c.json({ error: 'Not found' }, 404);

  // Build a sample payload matching the trigger source format
  const testPayload: Record<string, unknown> = {
    source: trigger.source,
    event: 'test',
    timestamp: new Date().toISOString(),
    data: {
      title: '[Test] Sample alert from ChannelOps',
      body: 'This is a test trigger event. If autoApprove is on, a draft will be created automatically.',
      severity: 'info',
    },
  };

  let deliveryStatus: 'ok' | 'error' = 'ok';
  let deliveryError: string | null = null;

  try {
    const res = await safeFetch(trigger.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ChannelOps-Secret': trigger.webhookSecret,
        'X-ChannelOps-Source': trigger.source,
      },
      body: JSON.stringify(testPayload),
      timeoutMs: 10_000,
    });
    if (!res.ok) {
      deliveryStatus = 'error';
      deliveryError = `Trigger webhook returned ${res.status}`;
    }
  } catch (err) {
    deliveryStatus = 'error';
    deliveryError = err instanceof Error ? err.message : String(err);
  }

  await markAgentTriggerFired(db, orgId, id);
  return c.json({
    ok: deliveryStatus === 'ok',
    status: deliveryStatus,
    ...(deliveryError && { error: deliveryError }),
    message: 'Test event fired. An announcement draft will appear shortly if autoApprove is on.',
  });
});
