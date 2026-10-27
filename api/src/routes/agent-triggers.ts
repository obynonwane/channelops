import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { getDb } from '../database.js';
import { agentTriggerRules } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkFeature } from '../middleware/plan-limits.js';
import type { HonoEnv } from '../hono-types.js';

export const agentTriggersRoute = new Hono<HonoEnv>();

agentTriggersRoute.use(orgContext);

const APP_URL = process.env['APP_URL'] ?? 'https://app.channelops.io';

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

agentTriggersRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const rows = await db
    .select()
    .from(agentTriggerRules)
    .where(eq(agentTriggerRules.orgId, orgId))
    .orderBy(agentTriggerRules.createdAt);

  return c.json({
    triggers: rows.map(t => ({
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

agentTriggersRoute.post('/', zValidator('json', createSchema), async c => {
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
  const [created] = await db.insert(agentTriggerRules).values({
    orgId,
    spaceId: body.spaceId,
    name: body.name,
    source: body.source,
    autoApprove: body.autoApprove,
    webhookUrl: 'pending',
    webhookSecret: secret,
  }).returning();

  if (!created) return c.json({ error: 'Failed to create trigger' }, 500);

  const webhookUrl = `${APP_URL}/api/agent-triggers/webhook/${created.id}`;
  const [updated] = await db
    .update(agentTriggerRules)
    .set({ webhookUrl })
    .where(eq(agentTriggerRules.id, created.id))
    .returning();

  if (!updated) return c.json({ error: 'Failed to update trigger URL' }, 500);

  return c.json({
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
  }, 201);
});

agentTriggersRoute.patch('/:id', zValidator('json', updateSchema), async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const [updated] = await db
    .update(agentTriggerRules)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.autoApprove !== undefined && { autoApprove: body.autoApprove }),
    })
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)))
    .returning();

  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ trigger: updated });
});

agentTriggersRoute.delete('/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await db
    .delete(agentTriggerRules)
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)))
    .returning();

  if (deleted.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});

agentTriggersRoute.post('/:id/test', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const [trigger] = await db
    .select()
    .from(agentTriggerRules)
    .where(and(eq(agentTriggerRules.id, id), eq(agentTriggerRules.orgId, orgId)));

  if (!trigger) return c.json({ error: 'Not found' }, 404);

  await db
    .update(agentTriggerRules)
    .set({ lastFiredAt: new Date() })
    .where(eq(agentTriggerRules.id, id));

  return c.json({ ok: true, message: 'Test event fired. An announcement draft will appear shortly.' });
});
