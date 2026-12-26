/**
 * Customers ask ChannelOps to make a Telegram bot or a Slack app for them. Staff finish each request in the admin app
 * (routes/admin-managed-bots.ts). Several requests can be open at once.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { requireConnectorAdmin } from '../middleware/space-access.js';
import { cancelPendingManagedBotRequest, listManagedBotRequests } from '../repositories/managed-bot-requests.js';
import { logActivity } from '../services/activity.js';
import { createRequest } from '../services/managed-bot-requests.js';
import type { HonoEnv } from '../hono-types.js';

export const managedBotsRoute = new Hono<HonoEnv>();

const botUsername = z
  .string()
  .min(3)
  .max(32)
  .regex(/^[a-zA-Z][a-zA-Z0-9_]*bot$/i, {
    message: 'Username must start with a letter, contain only letters, numbers and underscores, and end with "bot"',
  });

const requestSchema = z.discriminatedUnion('platform', [
  z.object({
    platform: z.literal('telegram'),
    botDisplayName: z.string().trim().min(2).max(64),
    botUsername,
    notes: z.string().max(500).optional().default(''),
  }),
  z.object({
    platform: z.literal('slack'),
    botDisplayName: z.string().trim().min(2).max(64),
    notes: z.string().max(500).optional().default(''),
  }),
]);

managedBotsRoute.post('/request', orgContext, requireConnectorAdmin, zValidator('json', requestSchema), async (c) => {
  const body = c.req.valid('json');
  const created = await createRequest(getDb(), {
    orgId: c.get('orgId'),
    userId: c.get('userId'),
    platform: body.platform,
    name: body.botDisplayName,
    username: body.platform === 'telegram' ? body.botUsername.toLowerCase() : '',
    notes: body.notes,
  });
  if (created === 'duplicate') {
    return c.json({ error: 'You already asked for one with this name. We will be in touch soon.' }, 409);
  }
  await logActivity(getDb(), {
    orgId: c.get('orgId'),
    actorId: c.get('userId'),
    action: 'managed_request.created',
    targetType: 'managed_bot_request',
    targetId: created.id,
    metadata: { platform: body.platform, name: body.botDisplayName },
  });
  return c.json({ ok: true, requestId: created.id }, 201);
});

managedBotsRoute.get('/my-requests', orgContext, async (c) => {
  const rows = await listManagedBotRequests(getDb(), c.get('orgId'));
  return c.json({
    requests: rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      status: r.status,
      botDisplayName: r.botDisplayName,
      botUsername: r.botUsername,
      notes: r.notes,
      adminNotes: r.adminNotes,
      requestedAt: r.requestedAt,
      fulfilledAt: r.fulfilledAt,
    })),
  });
});

managedBotsRoute.delete(
  '/my-requests/:id',
  orgContext,
  requireConnectorAdmin,
  zValidator('param', z.object({ id: z.string().uuid() })),
  async (c) => {
    const { id } = c.req.valid('param');
    const cancelled = await cancelPendingManagedBotRequest(getDb(), c.get('orgId'), id);
    if (!cancelled) return c.json({ error: 'We could not find an open request to cancel.' }, 404);
    await logActivity(getDb(), {
      orgId: c.get('orgId'),
      actorId: c.get('userId'),
      action: 'managed_request.cancelled',
      targetType: 'managed_bot_request',
      targetId: id,
    });
    return c.json({ ok: true });
  },
);
