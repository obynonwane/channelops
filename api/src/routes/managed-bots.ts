/**
 * Managed bot requests — customers ask ChannelOps to create a custom Telegram
 * bot on their behalf. Admin fulfils from the admin panel.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { getOrg } from '../repositories/orgs.js';
import { getUserContact } from '../repositories/users.js';
import {
  cancelManagedBotRequest,
  createManagedBotRequest,
  getLatestManagedBotRequest,
  getPendingManagedBotRequest,
} from '../repositories/managed-bot-requests.js';
import {
  getNewestOrgUserContactForStaff,
  getOrgNameForStaff,
  getPendingManagedBotRequestForStaff,
  listManagedBotRequestsForStaff,
  markManagedBotRequestFulfilled,
  markManagedBotRequestRejected,
} from '../repositories/admin/managed-bots.js';
import { sendEmail } from '../services/mailer.js';
import type { HonoEnv } from '../hono-types.js';
import { webAppUrl } from '../lib/web-url.js';
import { encryptSecret } from '../lib/secrets.js';
import { customBotMeta, newWebhookSecret, registerCustomBotWebhook } from '../services/telegram-connector.js';

export const managedBotsRoute = new Hono<HonoEnv>();

// ── Customer: submit a request ────────────────────────────────────────────────

const requestSchema = z.object({
  botDisplayName: z.string().min(2).max(64),
  botUsername: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*bot$/i, {
      message: 'Username must start with a letter, contain only letters, numbers and underscores, and end with "bot"',
    }),
  notes: z.string().max(500).optional().default(''),
});

managedBotsRoute.post('/request', orgContext, zValidator('json', requestSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { botDisplayName, botUsername, notes } = c.req.valid('json');
  const db = getDb();

  // One pending request per org at a time
  const existing = await getPendingManagedBotRequest(db, orgId);
  if (existing) {
    return c.json({ error: 'You already have a pending managed bot request. We will be in touch soon.' }, 409);
  }

  const req = await createManagedBotRequest(db, {
    orgId,
    botDisplayName,
    botUsername: botUsername.toLowerCase(),
    notes,
  });

  // Notify admin via email
  const adminEmail = process.env['ADMIN_NOTIFY_EMAIL'];
  const appUrl = process.env['APP_URL'] ?? 'http://localhost:3001';
  const user = await getUserContact(db, orgId, userId);
  const org = await getOrg(db, orgId);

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
      ]
        .filter(Boolean)
        .join('\n'),
      html: '',
    }).catch(() => {});
  }

  return c.json({ ok: true, requestId: req!.id }, 201);
});

// ── Customer: check their request status ──────────────────────────────────────

managedBotsRoute.get('/my-request', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const req = await getLatestManagedBotRequest(db, orgId);
  if (!req) return c.json({ request: null });
  return c.json({
    request: {
      id: req.id,
      status: req.status,
      botDisplayName: req.botDisplayName,
      botUsername: req.botUsername,
      notes: req.notes,
      adminNotes: req.adminNotes,
      requestedAt: req.requestedAt,
      fulfilledAt: req.fulfilledAt,
    },
  });
});

// ── Customer: cancel a pending request ───────────────────────────────────────

managedBotsRoute.delete('/my-request', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const req = await getPendingManagedBotRequest(db, orgId);
  if (!req) return c.json({ error: 'No pending request found' }, 404);

  await cancelManagedBotRequest(db, orgId, req.id);

  return c.json({ ok: true });
});

// ── Admin: list all requests ──────────────────────────────────────────────────

managedBotsRoute.get('/admin/requests', async (c) => {
  const token = c.req.header('x-admin-token');
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  const { verifyAdminSession } = await import('./admin.js');
  if (!(await verifyAdminSession(token))) return c.json({ error: 'Unauthorized' }, 401);

  const db = getDb();
  const status = c.req.query('status') ?? 'pending';

  const rows = await listManagedBotRequestsForStaff(db, status);

  // Enrich with org names
  const enriched = await Promise.all(
    rows.map(async (r) => {
      const orgName = await getOrgNameForStaff(db, r.orgId);
      const { encryptedToken: _stored, ...visible } = r;
      return { ...visible, orgName: orgName ?? r.orgId };
    }),
  );

  return c.json({ requests: enriched });
});

// ── Admin: fulfil a request ───────────────────────────────────────────────────

const fulfilSchema = z.object({
  botToken: z.string().min(10),
  adminNotes: z.string().max(500).optional().default(''),
});

managedBotsRoute.post('/admin/requests/:id/fulfil', zValidator('json', fulfilSchema), async (c) => {
  const token = c.req.header('x-admin-token');
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  const { verifyAdminSession } = await import('./admin.js');
  if (!(await verifyAdminSession(token))) return c.json({ error: 'Unauthorized' }, 401);

  const { id } = c.req.param();
  const { botToken, adminNotes } = c.req.valid('json');
  const db = getDb();

  const req = await getPendingManagedBotRequestForStaff(db, id);
  if (!req) return c.json({ error: 'Request not found or already processed' }, 404);

  // Validate the bot token with Telegram
  const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
  const tgData = (await tgRes.json()) as Record<string, unknown>;
  if (!tgData['ok']) {
    return c.json({ error: 'Invalid bot token — Telegram rejected it' }, 400);
  }
  const result = tgData['result'] as Record<string, unknown>;
  const verifiedUsername = String(result['username'] ?? '');

  // Create platform connection for the org, with its own webhook so groups added to the bot are detected
  const secret = newWebhookSecret();
  const encToken = encryptSecret(botToken);
  const { createPlatformConnection, deletePlatformConnection } =
    await import('../repositories/platform-connections.js');

  const conn = await createPlatformConnection(db, {
    orgId: req.orgId,
    platform: 'telegram',
    name: `@${verifiedUsername}`,
    status: 'active',
    meta: customBotMeta(verifiedUsername, botToken, secret, {
      botDisplayName: req.botDisplayName,
      managedByChannelOps: true,
    }),
  });
  try {
    await registerCustomBotWebhook(botToken, conn.id, secret);
  } catch (err) {
    await deletePlatformConnection(db, conn.id, req.orgId);
    return c.json({ error: (err as Error).message }, 502);
  }

  // Mark request fulfilled
  await markManagedBotRequestFulfilled(db, id, { encryptedToken: encToken, channelId: null, adminNotes });

  // Email the customer
  const user = await getNewestOrgUserContactForStaff(db, req.orgId);

  if (user?.email) {
    const appUrl = webAppUrl('https://app.channelops.io');
    const appName = process.env['APP_NAME'] ?? 'ChannelOps';
    sendEmail({
      to: user.email,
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
        `Next step: open ${appUrl}/settings/integrations, click "Add a Telegram group", and add`,
        `@${verifiedUsername} to each group with the link we give you. Make it an admin so it can post.`,
        '',
        `— The ${appName} team`,
      ]
        .filter((l) => l !== null)
        .join('\n'),
      html: '',
      fromName: appName,
    }).catch(() => {});
  }

  return c.json({ ok: true, connectionId: conn.id, botUsername: verifiedUsername });
});

// ── Admin: reject a request ───────────────────────────────────────────────────

const rejectSchema = z.object({
  adminNotes: z.string().min(1).max(500),
});

managedBotsRoute.post('/admin/requests/:id/reject', zValidator('json', rejectSchema), async (c) => {
  const token = c.req.header('x-admin-token');
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  const { verifyAdminSession } = await import('./admin.js');
  if (!(await verifyAdminSession(token))) return c.json({ error: 'Unauthorized' }, 401);

  const { id } = c.req.param();
  const { adminNotes } = c.req.valid('json');
  const db = getDb();

  const req = await getPendingManagedBotRequestForStaff(db, id);
  if (!req) return c.json({ error: 'Request not found or already processed' }, 404);

  await markManagedBotRequestRejected(db, id, adminNotes);

  // Email the customer
  const user = await getNewestOrgUserContactForStaff(db, req.orgId);
  if (user?.email) {
    const appName = process.env['APP_NAME'] ?? 'ChannelOps';
    sendEmail({
      to: user.email,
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
