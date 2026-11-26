/**
 * Managed bot requests — customers ask ChannelOps to create a custom Telegram
 * bot on their behalf. Admin fulfils from the admin panel.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import {
  managedBotRequests,
  platformConnections,
  channels,
  orgs,
  users,
} from '../db/index.js';
import { encryptSecret } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import type { HonoEnv } from '../hono-types.js';
import { webAppUrl } from '../lib/web-url.js';

export const managedBotsRoute = new Hono<HonoEnv>();

// ── Customer: submit a request ────────────────────────────────────────────────

const requestSchema = z.object({
  botDisplayName: z.string().min(2).max(64),
  botUsername:    z.string().min(3).max(32).regex(/^[a-zA-Z][a-zA-Z0-9_]*bot$/i, {
    message: 'Username must start with a letter, contain only letters, numbers and underscores, and end with "bot"',
  }),
  notes: z.string().max(500).optional().default(''),
});

managedBotsRoute.post('/request', orgContext, zValidator('json', requestSchema), async c => {
  const orgId  = c.get('orgId');
  const userId = c.get('userId');
  const { botDisplayName, botUsername, notes } = c.req.valid('json');
  const db = getDb();

  // One pending request per org at a time
  const existing = await db.query.managedBotRequests.findFirst({
    where: and(
      eq(managedBotRequests.orgId, orgId),
      eq(managedBotRequests.status, 'pending'),
    ),
  });
  if (existing) {
    return c.json({ error: 'You already have a pending managed bot request. We will be in touch soon.' }, 409);
  }

  const [req] = await db.insert(managedBotRequests).values({
    orgId,
    platform: 'telegram',
    botDisplayName,
    botUsername: botUsername.toLowerCase(),
    notes,
  }).returning();

  // Notify admin via email
  const adminEmail = process.env['ADMIN_NOTIFY_EMAIL'];
  const appUrl     = process.env['APP_URL'] ?? 'http://localhost:3001';
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { email: true, name: true } });
  const org  = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { name: true } });

  if (adminEmail) {
    sendEmail({
      to: adminEmail,
      subject: `New managed Telegram bot request — ${org?.name ?? orgId}`,
      text: [
        `Org: ${org?.name ?? orgId} (${orgId})`,
        `Requested by: ${user?.name ?? ''} <${user?.email ?? ''}>`,
        `Bot display name: ${botDisplayName}`,
        `Bot username: @${botUsername}`,
        notes ? `Notes: ${notes}` : '',
        '',
        `Fulfil at: ${appUrl}/admin → Managed Bots`,
      ].filter(Boolean).join('\n'),
      html: '',
    }).catch(() => {});
  }

  return c.json({ ok: true, requestId: req!.id }, 201);
});

// ── Customer: check their request status ──────────────────────────────────────

managedBotsRoute.get('/my-request', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const req = await db.query.managedBotRequests.findFirst({
    where: eq(managedBotRequests.orgId, orgId),
    orderBy: desc(managedBotRequests.requestedAt),
  });

  if (!req) return c.json({ request: null });
  return c.json({
    request: {
      id:             req.id,
      status:         req.status,
      botDisplayName: req.botDisplayName,
      botUsername:    req.botUsername,
      notes:          req.notes,
      adminNotes:     req.adminNotes,
      requestedAt:    req.requestedAt,
      fulfilledAt:    req.fulfilledAt,
    },
  });
});

// ── Customer: cancel a pending request ───────────────────────────────────────

managedBotsRoute.delete('/my-request', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const req = await db.query.managedBotRequests.findFirst({
    where: and(eq(managedBotRequests.orgId, orgId), eq(managedBotRequests.status, 'pending')),
  });
  if (!req) return c.json({ error: 'No pending request found' }, 404);

  await db.update(managedBotRequests)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(eq(managedBotRequests.id, req.id));

  return c.json({ ok: true });
});

// ── Admin: list all requests ──────────────────────────────────────────────────

managedBotsRoute.get('/admin/requests', async c => {
  const token = c.req.header('x-admin-token');
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  const { verifyAdminToken } = await import('./admin.js');
  if (!verifyAdminToken(token)) return c.json({ error: 'Unauthorized' }, 401);

  const db = getDb();
  const status = c.req.query('status') ?? 'pending';

  const rows = await db.query.managedBotRequests.findMany({
    where: status === 'all' ? undefined : eq(managedBotRequests.status, status),
    orderBy: desc(managedBotRequests.requestedAt),
    with: { },
  });

  // Enrich with org names
  const enriched = await Promise.all(rows.map(async r => {
    const org = await db.query.orgs.findFirst({ where: eq(orgs.id, r.orgId), columns: { name: true } });
    return { ...r, orgName: org?.name ?? r.orgId };
  }));

  return c.json({ requests: enriched });
});

// ── Admin: fulfil a request ───────────────────────────────────────────────────

const fulfilSchema = z.object({
  botToken:   z.string().min(10),
  adminNotes: z.string().max(500).optional().default(''),
});

managedBotsRoute.post('/admin/requests/:id/fulfil', zValidator('json', fulfilSchema), async c => {
  const token = c.req.header('x-admin-token');
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  const { verifyAdminToken } = await import('./admin.js');
  if (!verifyAdminToken(token)) return c.json({ error: 'Unauthorized' }, 401);

  const { id } = c.req.param();
  const { botToken, adminNotes } = c.req.valid('json');
  const db = getDb();

  const req = await db.query.managedBotRequests.findFirst({
    where: and(eq(managedBotRequests.id, id), eq(managedBotRequests.status, 'pending')),
  });
  if (!req) return c.json({ error: 'Request not found or already processed' }, 404);

  // Validate the bot token with Telegram
  const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
  const tgData = await tgRes.json() as Record<string, unknown>;
  if (!tgData['ok']) {
    return c.json({ error: 'Invalid bot token — Telegram rejected it' }, 400);
  }
  const result = tgData['result'] as Record<string, unknown>;
  const verifiedUsername = String(result['username'] ?? '');

  // Create platform connection for the org
  const encToken = encryptSecret(botToken);
  const { createPlatformConnection } = await import('../repositories/platform-connections.js');
  const { upsertChannel } = await import('../repositories/channels.js');

  const conn = await createPlatformConnection(db, {
    orgId:    req.orgId,
    platform: 'telegram',
    name:     `@${verifiedUsername}`,
    status:   'active',
    meta: {
      sharedBot: false,
      botUsername: verifiedUsername,
      botDisplayName: req.botDisplayName,
      customBotToken: encToken,
      managedByChannelOps: true,
    },
  });

  const ch = await upsertChannel(db, {
    orgId:                req.orgId,
    platformConnectionId: conn.id,
    platform:             'telegram',
    externalId:           `managed:${req.orgId}`,
    name:                 `@${verifiedUsername} (${req.botDisplayName})`,
    env:                  'live',
  });

  // Mark request fulfilled
  await db.update(managedBotRequests)
    .set({
      status:         'fulfilled',
      encryptedToken: encToken,
      channelId:      ch.id,
      adminNotes,
      fulfilledAt:    new Date(),
      updatedAt:      new Date(),
    })
    .where(eq(managedBotRequests.id, id));

  // Email the customer
  const org  = await db.query.orgs.findFirst({ where: eq(orgs.id, req.orgId), columns: { name: true } });
  const user = await db.query.users.findFirst({
    where: and(eq(users.orgId, req.orgId)),
    columns: { email: true, name: true },
    orderBy: desc(users.createdAt),
  });

  if (user?.email) {
    const appUrl  = webAppUrl('https://app.channelops.io');
    const appName = process.env['APP_NAME'] ?? 'ChannelOps';
    sendEmail({
      to:      user.email,
      subject: `Your Telegram bot @${verifiedUsername} is ready`,
      text: [
        `Hi ${user.name ?? ''},`,
        '',
        `Your custom Telegram bot is set up and ready to use.`,
        '',
        `Bot name:     ${req.botDisplayName}`,
        `Bot username: @${verifiedUsername}`,
        '',
        adminNotes ? `Note from our team: ${adminNotes}` : '',
        '',
        `Next step: invite @${verifiedUsername} to your Telegram groups as an admin,`,
        `then come back to ${appUrl}/settings/integrations to connect those groups.`,
        '',
        `— The ${appName} team`,
      ].filter(l => l !== null).join('\n'),
      html: '',
      fromName: appName,
    }).catch(() => {});
  }

  return c.json({ ok: true, connectionId: conn.id, channelId: ch.id, botUsername: verifiedUsername });
});

// ── Admin: reject a request ───────────────────────────────────────────────────

const rejectSchema = z.object({
  adminNotes: z.string().min(1).max(500),
});

managedBotsRoute.post('/admin/requests/:id/reject', zValidator('json', rejectSchema), async c => {
  const token = c.req.header('x-admin-token');
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  const { verifyAdminToken } = await import('./admin.js');
  if (!verifyAdminToken(token)) return c.json({ error: 'Unauthorized' }, 401);

  const { id } = c.req.param();
  const { adminNotes } = c.req.valid('json');
  const db = getDb();

  const req = await db.query.managedBotRequests.findFirst({
    where: and(eq(managedBotRequests.id, id), eq(managedBotRequests.status, 'pending')),
  });
  if (!req) return c.json({ error: 'Request not found or already processed' }, 404);

  await db.update(managedBotRequests)
    .set({ status: 'rejected', adminNotes, fulfilledAt: new Date(), updatedAt: new Date() })
    .where(eq(managedBotRequests.id, id));

  // Email the customer
  const user = await db.query.users.findFirst({
    where: and(eq(users.orgId, req.orgId)),
    columns: { email: true, name: true },
    orderBy: desc(users.createdAt),
  });

  if (user?.email) {
    const appName = process.env['APP_NAME'] ?? 'ChannelOps';
    sendEmail({
      to:      user.email,
      subject: `Update on your Telegram bot request`,
      text: [
        `Hi ${user.name ?? ''},`,
        '',
        `We weren't able to set up your requested bot (@${req.botUsername}) at this time.`,
        '',
        `Reason: ${adminNotes}`,
        '',
        `Please contact support if you have questions.`,
        '',
        `— The ${appName} team`,
      ].join('\n'),
      html: '',
      fromName: appName,
    }).catch(() => {});
  }

  return c.json({ ok: true });
});
