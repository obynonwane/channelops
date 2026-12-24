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
import { getOrg } from '../repositories/orgs.js';
import { getUserContact } from '../repositories/users.js';
import {
  cancelPendingManagedBotRequest,
  createManagedBotRequest,
  listManagedBotRequests,
  listPendingManagedBotRequests,
} from '../repositories/managed-bot-requests.js';
import { sendEmail } from '../services/mailer.js';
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

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function tellStaff(o: {
  orgId: string;
  userId: string;
  platform: string;
  name: string;
  username: string;
  notes: string;
}) {
  const { orgId, userId, platform, name, username, notes } = o;
  const adminEmail = process.env['ADMIN_NOTIFY_EMAIL'];
  if (!adminEmail) return;
  const db = getDb();
  const [user, org] = await Promise.all([getUserContact(db, orgId, userId), getOrg(db, orgId)]);
  const what = platform === 'slack' ? 'Slack app' : 'Telegram bot';
  sendEmail({
    to: adminEmail,
    subject: `New ${what} request — ${org?.name ?? orgId}`,
    text: [
      `Org: ${org?.name ?? orgId} (${orgId})`,
      `Requested by: ${user?.name ?? ''} <${user?.email ?? ''}>`,
      `Name: ${name}`,
      username ? `Username: @${username}` : '',
      notes ? `Notes: ${notes}` : '',
      '',
      `Fulfil in the admin app → Bot and app requests`,
    ]
      .filter(Boolean)
      .join('\n'),
    html: '',
  }).catch(() => {});
}

managedBotsRoute.post('/request', orgContext, requireConnectorAdmin, zValidator('json', requestSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();
  const open = await listPendingManagedBotRequests(db, orgId);
  if (open.some((r) => r.platform === body.platform && sameName(r.botDisplayName, body.botDisplayName))) {
    return c.json({ error: 'You already asked for one with this name. We will be in touch soon.' }, 409);
  }
  const username = body.platform === 'telegram' ? body.botUsername.toLowerCase() : '';
  const created = await createManagedBotRequest(db, {
    orgId,
    platform: body.platform,
    botDisplayName: body.botDisplayName,
    botUsername: username,
    notes: body.notes,
  });
  await tellStaff({
    orgId,
    userId: c.get('userId'),
    platform: body.platform,
    name: body.botDisplayName,
    username,
    notes: body.notes,
  });
  return c.json({ ok: true, requestId: created!.id }, 201);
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
    const cancelled = await cancelPendingManagedBotRequest(getDb(), c.get('orgId'), c.req.valid('param').id);
    if (!cancelled) return c.json({ error: 'We could not find an open request to cancel.' }, 404);
    return c.json({ ok: true });
  },
);
