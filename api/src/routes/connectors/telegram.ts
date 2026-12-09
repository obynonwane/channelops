import { Hono } from 'hono';
import { timingSafeEqual } from 'crypto';
import { soleOwner } from '../../lib/sole-owner.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import {
  findConnectionForPlatform,
  listConnectionSummariesByOrg,
  getPlatformConnection,
  updatePlatformConnectionMeta,
} from '../../repositories/platform-connections.js';
import {
  getChannel,
  listChannelSummariesByConnection,
  listChannelsOnPlatformAcrossOrgs,
  findMonitoredChannelsAcrossOrgs,
  markChannelDisconnected,
} from '../../repositories/channels.js';
import { getSpace } from '../../repositories/spaces.js';
import { canManageSpace } from '../../lib/space-access.js';
import { getUserContact } from '../../repositories/users.js';
import { getOrgPlan } from '../../repositories/plan-limits.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import {
  getSharedBotInfo,
  createInviteSession,
  getInviteSession,
  handleStartCommand,
  handleMyChatMember,
  handleConnectWithoutCode,
  addTelegramChannel,
  getOrCreateTelegramConnection,
  telegramApi,
  setTelegramBotBranding,
  connectCustomBot,
  getCustomBotForWebhook,
  ownBotTokenOf,
  ownBotUsernameOf,
  publicConnectionMeta,
  readTelegramMessage,
  disconnectOwnBot,
  WEBHOOK_UPDATES,
} from '../../services/telegram-connector.js';
import { handleOwnBotUpdate, handleTelegramCallbackQuery } from '../../services/telegram-ack.js';
import type { HonoEnv } from '../../hono-types.js';
import { apiPublicUrl } from '../../lib/public-url.js';

/** Logs the message only: a database error can carry the query's parameters, which include confirmation tokens. */
function logFailure(what: string, err: unknown): void {
  console.error(what, err instanceof Error ? err.message : 'unknown error');
}

export const telegramRoute = new Hono<HonoEnv>();

const API_BASE = apiPublicUrl();

// ── GET /connections — list org's Telegram channels ──────────────────────────
telegramRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const conns = await listConnectionSummariesByOrg(db, orgId, 'telegram');

  // Attach channel count
  const result = await Promise.all(
    conns.map(async (conn) => {
      const chans = await listChannelSummariesByConnection(db, orgId, conn.id);
      return { ...conn, meta: publicConnectionMeta(conn.meta), channels: chans };
    }),
  );

  return c.json({ connections: result });
});

// ── GET /bot-info — shared bot username (shown in UI instructions) ────────────
telegramRoute.get('/bot-info', orgContext, async (c) => {
  try {
    const conn = await findConnectionForPlatform(getDb(), c.get('orgId'), 'telegram');
    const username = ownBotUsernameOf(conn?.meta) ?? (await getSharedBotInfo()).username;
    return c.json({ botUsername: username, startgroupBase: `https://t.me/${username}?startgroup=` });
  } catch {
    return c.json({ error: 'TELEGRAM_BOT_TOKEN not configured' }, 503);
  }
});

// ── POST /invite — create an invite session → return deep link ────────────────
telegramRoute.post(
  '/invite',
  orgContext,
  zValidator('json', z.object({ spaceId: z.string().uuid().optional() })),
  async (c) => {
    const orgId = c.get('orgId');
    const userId = c.get('userId');
    const { spaceId } = c.req.valid('json');

    const db = getDb();
    const own = ownBotUsernameOf((await findConnectionForPlatform(db, orgId, 'telegram'))?.meta);
    let botUsername: string;
    try {
      botUsername = own ?? (await getSharedBotInfo()).username;
    } catch {
      return c.json({ error: 'Telegram bot is not configured on this server.' }, 503);
    }

    if (spaceId) {
      if (!(await getSpace(db, spaceId, orgId))) return c.json({ error: 'That team was not found.' }, 400);
      if (!(await canManageSpace(db, userId, c.get('orgRole'), spaceId))) {
        return c.json({ error: 'You do not have access to add groups to that team.' }, 403);
      }
    }

    // Fetch the operator's email for group-detected notification
    const user = await getUserContact(db, orgId, userId);
    const notifyEmail = user?.email ?? null;

    const code = createInviteSession(orgId, spaceId ?? null, notifyEmail, userId);
    const startgroupLink = `https://t.me/${botUsername}?startgroup=${code}`;

    return c.json({ code, botUsername, startgroupLink });
  },
);

// ── GET /pending/:code — poll for whether the group has been detected ─────────
telegramRoute.get('/pending/:code', orgContext, async (c) => {
  const code = c.req.param('code');
  const orgId = c.get('orgId');
  const session = getInviteSession(code);

  if (!session || session.orgId !== orgId) {
    return c.json({ detected: false, expired: true });
  }

  if (session.detectedChannelId) {
    const db = getDb();
    const channel = await getChannel(db, orgId, session.detectedChannelId);
    return c.json({ detected: true, channel });
  }

  return c.json({ detected: false, expired: false });
});

// ── POST /webhook — Telegram pushes all updates here (single shared bot) ──────
telegramRoute.post('/webhook', async (c) => {
  const secret = process.env['TELEGRAM_WEBHOOK_SECRET'];
  if (!secret) return c.json({ error: 'Telegram webhook is not configured' }, 503);
  const sent = Buffer.from(c.req.header('x-telegram-bot-api-secret-token') ?? '');
  const wanted = Buffer.from(secret);
  if (sent.length !== wanted.length || !timingSafeEqual(sent, wanted)) {
    return c.json({ error: 'Invalid secret token' }, 401);
  }

  const update = (await c.req.json()) as Record<string, unknown>;
  const db = getDb();

  const callbackQuery = update['callback_query'] as Record<string, unknown> | undefined;
  if (callbackQuery) {
    try {
      await handleTelegramCallbackQuery(db, callbackQuery);
    } catch (err) {
      logFailure('Telegram confirmation tap failed', err);
    }
    return c.json({ ok: true });
  }

  // Auto-detect group when bot receives /start <code> message
  const message = update['message'] as Record<string, unknown> | undefined;
  if (message) {
    const m = readTelegramMessage(message);
    const { text, chatId, chatTitle, chatType, msgId } = m;

    // /connect command — re-registration with optional code
    const connectMatch = text.match(/^\/connect(?:@\S+)?(?:\s+([A-Za-z0-9]+))?/);
    if (connectMatch) {
      const code = connectMatch[1];
      if (code) {
        await handleStartCommand(db, code, chatId, chatTitle);
      } else {
        await handleConnectWithoutCode(db, chatId);
      }
    }

    // Extract /start <code> (groups only)
    const startMatch = text.match(/^\/start(?:@\S+)?\s+([A-Za-z0-9]+)/);
    if (startMatch && chatType !== 'private') {
      const code = startMatch[1]!;
      await handleStartCommand(db, code, chatId, chatTitle);
    }

    // Ingest as a monitored message for any already-registered channel
    if (chatId && text.trim() && !startMatch) {
      const chan = soleOwner(await findMonitoredChannelsAcrossOrgs(db, 'telegram', chatId));
      if (chan) {
        const { ingestMessage } = await import('../../services/monitoring.js');
        await ingestMessage(db, {
          orgId: chan.orgId,
          platform: 'telegram',
          externalChannelId: chatId,
          externalMsgId: msgId,
          senderId: m.senderId,
          senderName: m.senderName,
          body: text,
        });
      }
    }
  }

  // Handle my_chat_member — bot was added/removed from a group
  const myChatMember = update['my_chat_member'] as Record<string, unknown> | undefined;
  if (myChatMember) {
    const newMember = myChatMember['new_chat_member'] as Record<string, unknown> | undefined;
    const status = String(newMember?.['status'] ?? '');
    const chat = myChatMember['chat'] as Record<string, unknown> | undefined;
    const chatId = String(chat?.['id'] ?? '');
    const chatTitle = String(chat?.['title'] ?? chat?.['first_name'] ?? '');

    // Auto-register when bot is added as admin or member
    await handleMyChatMember(db, status, chatId, chatTitle);

    // If bot was kicked/left, mark channel health as disconnected
    if ((status === 'kicked' || status === 'left') && chatId) {
      const chans = await listChannelsOnPlatformAcrossOrgs(db, 'telegram', chatId);
      for (const chan of chans) await markChannelDisconnected(db, chan.id);
    }
  }

  return c.json({ ok: true });
});

// ── POST /channels — manually add a Telegram group (fallback) ─────────────────
telegramRoute.post(
  '/channels',
  orgContext,
  zValidator(
    'json',
    z.object({
      chatId: z.string().min(1),
      chatName: z.string().min(1),
      env: z.enum(['live', 'test']).default('live'),
    }),
  ),
  async (c) => {
    const orgId = c.get('orgId');
    const { chatId, chatName, env } = c.req.valid('json');
    const db = getDb();
    try {
      const channel = await addTelegramChannel(db, orgId, chatId, chatName, env);
      return c.json({ channel }, 201);
    } catch (err) {
      return c.json({ error: String(err) }, 400);
    }
  },
);

// ── DELETE /channels/:id — disconnect a Telegram group ───────────────────────
telegramRoute.delete('/channels/:id', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('id');
  const db = getDb();

  const conn = await findConnectionForPlatform(db, orgId, 'telegram');
  if (!conn) return c.json({ error: 'No Telegram connection found' }, 404);

  const chan = await getChannel(db, orgId, channelId);
  if (!chan || chan.platformConnectionId !== conn.id) return c.json({ error: 'Channel not found' }, 404);

  await markChannelDisconnected(db, chan.id);

  return c.json({ ok: true });
});

// ── GET /setup-webhook — one-time admin call to register webhook with Telegram ─
telegramRoute.get('/setup-webhook', async (c) => {
  // Simple secret check so this can't be called by anyone
  const adminKey = process.env['ADMIN_API_KEY'];
  if (!adminKey || c.req.header('x-admin-key') !== adminKey) return c.json({ error: 'Forbidden' }, 403);

  try {
    const result = await telegramApi('setWebhook', {
      url: `${API_BASE}/webhooks/telegram`,
      allowed_updates: WEBHOOK_UPDATES,
      secret_token: process.env['TELEGRAM_WEBHOOK_SECRET'],
    });
    return c.json(result);
  } catch (err) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── GET /branding — fetch bot branding (Growth+ plan) ─────────────────────────
telegramRoute.get('/branding', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const plan = await getOrgPlan(db, orgId);
  if (!['growth', 'scale', 'enterprise'].includes(plan)) {
    return c.json({ error: 'Bot branding requires the Growth plan or higher.' }, 403);
  }

  const conn = await findConnectionForPlatform(db, orgId, 'telegram');
  const meta = (conn?.meta ?? {}) as Record<string, string>;
  return c.json({ displayName: meta['brandDisplayName'] ?? '', aboutText: meta['brandAboutText'] ?? '' });
});

// ── PATCH /branding — update bot branding (Growth+ plan) ──────────────────────
telegramRoute.patch(
  '/branding',
  orgContext,
  zValidator('json', z.object({ displayName: z.string().max(64), aboutText: z.string().max(120) })),
  async (c) => {
    const orgId = c.get('orgId');
    const { displayName, aboutText } = c.req.valid('json');
    const db = getDb();

    const plan = await getOrgPlan(db, orgId);
    if (!['growth', 'scale', 'enterprise'].includes(plan)) {
      return c.json({ error: 'Bot branding requires the Growth plan or higher.' }, 403);
    }

    const conn = await findConnectionForPlatform(db, orgId, 'telegram');
    const ownToken = ownBotTokenOf(conn?.meta);
    if (ownToken) {
      try {
        await setTelegramBotBranding(displayName, aboutText, ownToken);
      } catch (err) {
        return c.json({ error: `Failed to update bot name: ${String(err)}` }, 502);
      }
    }

    if (conn) {
      const meta = (conn.meta ?? {}) as Record<string, string>;
      await updatePlatformConnectionMeta(db, conn.id, orgId, {
        ...meta,
        brandDisplayName: displayName,
        brandAboutText: aboutText,
      });
    }

    return c.json({ ok: true });
  },
);

// ── POST /connect-custom-bot — Scale/Enterprise only custom bot token ──────────
telegramRoute.post(
  '/connect-custom-bot',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', z.object({ botToken: z.string().min(1) })),
  async (c) => {
    const orgId = c.get('orgId');
    const { botToken } = c.req.valid('json');
    const db = getDb();

    const plan = await getOrgPlan(db, orgId);
    if (!['scale', 'enterprise'].includes(plan)) {
      return c.json({ error: 'Custom bot tokens require the Scale or Enterprise plan.' }, 403);
    }

    const result = await connectCustomBot(db, orgId, botToken);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ connectionId: result.connectionId, botUsername: result.botUsername }, 201);
  },
);

// ── DELETE /connections/:id — disconnect the organisation's Telegram connection ──
telegramRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const conn = await getPlatformConnection(db, c.req.param('id'), orgId);
  if (!conn || conn.platform !== 'telegram') return c.json({ error: 'Connection not found' }, 404);

  const result = await disconnectOwnBot(db, orgId, conn);
  if (!result.ok) return c.json({ error: result.error }, result.status);
  return c.json({ ok: true, groupsKept: result.groupsKept });
});

// ── POST /webhook/:connectionId — updates for an organisation's own bot ──────
telegramRoute.post('/webhook/:connectionId', async (c) => {
  const id = c.req.param('connectionId');
  const bot = z.string().uuid().safeParse(id).success ? await getCustomBotForWebhook(getDb(), id) : null;
  const sent = Buffer.from(c.req.header('x-telegram-bot-api-secret-token') ?? '');
  const wanted = Buffer.from(bot?.webhookSecret ?? '');
  if (!bot || sent.length !== wanted.length || !timingSafeEqual(sent, wanted)) {
    return c.json({ error: 'Invalid secret token' }, 401);
  }

  let update: Record<string, unknown>;
  try {
    update = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid body' }, 400);
  }
  try {
    await handleOwnBotUpdate(getDb(), bot, update);
  } catch (err) {
    logFailure('Telegram own-bot update failed', err);
  }
  return c.json({ ok: true });
});

// Re-export for app.ts webhook handler (no auth, called by Telegram directly)
export { telegramRoute as telegramConnectorRoute };
