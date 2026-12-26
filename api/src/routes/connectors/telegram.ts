import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { timingSafeEqual } from 'crypto';
import { onePerOrg } from '../../lib/sole-owner.js';
import { removeTelegramChannel } from '../../services/telegram-channel-remove.js';
import { withChannelPreviews } from '../../services/connection-channels.js';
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
  listChannelsOnPlatformAcrossOrgs,
  findMonitoredChannelsAcrossOrgs,
  markChannelDisconnected,
} from '../../repositories/channels.js';
import { callerOf } from '../../lib/space-access.js';
import { getUserContact } from '../../repositories/users.js';
import { readStoredLogo } from '../../services/org-logo.js';
import { orgContext } from '../../middleware/org-context.js';
import { canRemoveChannel, canSeeChannel } from '../../services/channel-settings.js';
import { requireConnectorAdmin, requireSender } from '../../middleware/space-access.js';
import {
  getSharedBotInfo,
  createInviteSession,
  markInviteAsTest,
  getInviteSession,
  handleStartCommand,
  refreshOwnBotWebhook,
  handleMyChatMember,
  handleConnectWithoutCode,
  addTelegramChannel,
  getOrCreateTelegramConnection,
  setTelegramBotBranding,
  setTelegramBotPicture,
  connectCustomBot,
  getCustomBotForWebhook,
  ownBotTokenOf,
  ownBotUsernameOf,
  publicConnectionMeta,
  readTelegramMessage,
  disconnectOwnBot,
} from '../../services/telegram-connector.js';
import { handleOwnBotUpdate, handleTelegramCallbackQuery } from '../../services/telegram-ack.js';
import { handleChannelPost } from '../../services/telegram-updates.js';
import { botTokenFor, telegramBotOfOrg } from '../../services/telegram-bot-choice.js';
import { checkBotCanPost } from '../../services/telegram-chat-check.js';
import type { HonoEnv } from '../../hono-types.js';

/** Logs the message only: a database error can carry the query's parameters, which include confirmation tokens. */
function logFailure(what: string, err: unknown): void {
  console.error(what, err instanceof Error ? err.message : 'unknown error');
}

export const telegramRoute = new Hono<HonoEnv>();

// ── GET /connections — list org's Telegram channels ──────────────────────────
telegramRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const conns = await listConnectionSummariesByOrg(db, orgId, 'telegram');

  const result = await withChannelPreviews(
    db,
    orgId,
    conns.map((conn) => ({ ...conn, meta: publicConnectionMeta(conn.meta) })),
  );

  return c.json({ connections: result });
});

// ── GET /bot-info — shared bot username (shown in UI instructions) ────────────
telegramRoute.get(
  '/bot-info',
  orgContext,
  zValidator('query', z.object({ connectionId: z.string().uuid().optional() })),
  async (c) => {
    const db = getDb();
    const { connectionId } = c.req.valid('query');
    if (connectionId) {
      const bot = await telegramBotOfOrg(db, c.get('orgId'), connectionId);
      if (!bot) return c.json({ error: 'We could not find that bot.' }, 404);
      return c.json({ botUsername: bot.username, startgroupBase: `https://t.me/${bot.username}?startgroup=` });
    }
    try {
      const conn = await findConnectionForPlatform(db, c.get('orgId'), 'telegram');
      const username = ownBotUsernameOf(conn?.meta) ?? (await getSharedBotInfo()).username;
      return c.json({ botUsername: username, startgroupBase: `https://t.me/${username}?startgroup=` });
    } catch {
      return c.json({ error: 'TELEGRAM_BOT_TOKEN not configured' }, 503);
    }
  },
);

function startInvite(o: {
  orgId: string;
  spaceId: string | null;
  notifyEmail: string | null;
  userId: string;
  audienceIds: string[];
  env: 'live' | 'test';
}) {
  const code = createInviteSession(o.orgId, o.spaceId, o.notifyEmail, o.userId, o.audienceIds);
  if (o.env === 'test') markInviteAsTest(code);
  return code;
}

type InviteBot = { username: string; ownConnectionId?: string };

async function ownBotOf(db: ReturnType<typeof getDb>, orgId: string, connectionId: string | undefined) {
  if (connectionId) {
    const chosen = await telegramBotOfOrg(db, orgId, connectionId);
    return chosen ? { username: chosen.username, connectionId: chosen.connectionId } : null;
  }
  const existing = await findConnectionForPlatform(db, orgId, 'telegram');
  const username = ownBotUsernameOf(existing?.meta);
  return username && existing ? { username, connectionId: existing.id } : undefined;
}

async function inviteBotUsername(
  db: ReturnType<typeof getDb>,
  orgId: string,
  connectionId: string | undefined,
): Promise<InviteBot | { error: string; status: 404 | 503 }> {
  const own = await ownBotOf(db, orgId, connectionId);
  if (own === null) return { error: 'We could not find that bot.', status: 404 };
  if (own) return { username: own.username, ownConnectionId: own.connectionId };
  try {
    return { username: (await getSharedBotInfo()).username };
  } catch {
    return { error: 'Telegram bot is not configured on this server.', status: 503 };
  }
}

// ── POST /invite — create an invite session → return deep link ────────────────
telegramRoute.post(
  '/invite',
  orgContext,
  requireSender('Only people who can send announcements can do this.'),
  zValidator(
    'json',
    audienceRule(
      z.object({
        connectionId: z.string().uuid().optional(),
        ...envAndAudienceFields,
      }),
    ),
  ),
  async (c) => {
    const orgId = c.get('orgId');
    const userId = c.get('userId');
    const { spaceId, audiences, env, connectionId } = c.req.valid('json');

    const db = getDb();
    const bot = await inviteBotUsername(db, orgId, connectionId);
    if ('error' in bot) return c.json({ error: bot.error }, bot.status);
    const botUsername = bot.username;

    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    if (bot.ownConnectionId) await refreshOwnBotWebhook(db, bot.ownConnectionId);

    // Fetch the operator's email for group-detected notification
    const user = await getUserContact(db, orgId, userId);
    const notifyEmail = user?.email ?? null;

    const { audienceIds, spaceId: inSpace } = add.placement;
    const code = startInvite({ orgId, spaceId: inSpace, notifyEmail, userId, audienceIds, env });
    const startgroupLink = `https://t.me/${botUsername}?startgroup=${code}`;

    const startchannelLink = `https://t.me/${botUsername}?startchannel&admin=post_messages`;

    return c.json({ code, botUsername, startgroupLink, startchannelLink });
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
    return c.json({ detected: true, channel, sharedWithOthers: channel?.isShared === true });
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
      const owners = onePerOrg(await findMonitoredChannelsAcrossOrgs(db, 'telegram', chatId));
      const { ingestMessage } = await import('../../services/monitoring.js');
      await Promise.allSettled(
        owners.map((chan) =>
          ingestMessage(db, {
            orgId: chan.orgId,
            platform: 'telegram',
            externalChannelId: chatId,
            externalMsgId: msgId,
            senderId: m.senderId,
            senderName: m.senderName,
            body: text,
          }),
        ),
      );
    }
  }

  const channelPost = update['channel_post'] as Record<string, unknown> | undefined;
  if (channelPost) await handleChannelPost(db, channelPost);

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
    audienceRule(
      z.object({
        chatId: z.string().min(1),
        chatName: z.string().min(1),
        connectionId: z.string().uuid().optional(),
        ...envAndAudienceFields,
      }),
    ),
  ),
  async (c) => {
    const orgId = c.get('orgId');
    const { chatId, chatName, env, audiences, spaceId, connectionId } = c.req.valid('json');
    const db = getDb();
    const chosen = connectionId ? await telegramBotOfOrg(db, orgId, connectionId) : null;
    if (connectionId && !chosen) return c.json({ error: 'We could not find that bot.' }, 404);
    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    const token = await botTokenFor(db, orgId, chosen?.connectionId).catch(() => null);
    if (!token) return c.json({ error: 'Telegram bot is not configured on this server.' }, 503);
    const check = await checkBotCanPost(token, chatId);
    if (!check.ok) return c.json({ error: check.reason }, 400);
    try {
      const channel = await addTelegramChannel(db, orgId, {
        chatId,
        chatName,
        env,
        ...add.placement,
        ...(chosen && { connectionId: chosen.connectionId }),
      });
      return c.json({ channel }, 201);
    } catch (err) {
      return c.json({ error: String(err) }, 400);
    }
  },
);

// ── DELETE /channels/:id — disconnect a Telegram group ───────────────────────
telegramRoute.delete(
  '/channels/:id',
  orgContext,
  requireSender('Only people who can send announcements can do this.'),
  async (c) => {
    const orgId = c.get('orgId');
    const channelId = c.req.param('id');
    const db = getDb();

    const conn = await findConnectionForPlatform(db, orgId, 'telegram');
    if (!conn) return c.json({ error: 'No Telegram connection found' }, 404);

    const chan = await getChannel(db, orgId, channelId);
    if (!chan || chan.platformConnectionId !== conn.id) return c.json({ error: 'Channel not found' }, 404);
    if (!(await canSeeChannel(db, callerOf(c), chan.id))) return c.json({ error: 'Channel not found' }, 404);
    if (!(await canRemoveChannel(db, callerOf(c), chan.id))) {
      return c.json({ error: 'You need to run every Space this channel is in to remove it.' }, 403);
    }

    await markChannelDisconnected(db, chan.id);

    return c.json({ ok: true });
  },
);

telegramRoute.post(
  '/channels/:id/remove',
  orgContext,
  requireConnectorAdmin,
  zValidator('param', z.object({ id: z.string().uuid() })),
  async (c) => {
    const result = await removeTelegramChannel(getDb(), c.get('orgId'), c.req.valid('param').id);
    if (result === 'not_found') return c.json({ error: 'Channel not found' }, 404);
    return c.json(result);
  },
);

// ── GET /branding — fetch bot branding ─────────────────────────
telegramRoute.get('/branding', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const conn = await findConnectionForPlatform(db, orgId, 'telegram');
  const meta = (conn?.meta ?? {}) as Record<string, string>;
  return c.json({
    displayName: meta['brandDisplayName'] ?? '',
    aboutText: meta['brandAboutText'] ?? '',
    ownBot: !!ownBotTokenOf(conn?.meta),
  });
});

// ── PATCH /branding — update bot branding ──────────────────────
telegramRoute.patch(
  '/branding',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', z.object({ displayName: z.string().max(64), aboutText: z.string().max(120) })),
  async (c) => {
    const orgId = c.get('orgId');
    const { displayName, aboutText } = c.req.valid('json');
    const db = getDb();

    const conn = await findConnectionForPlatform(db, orgId, 'telegram');
    if (!conn) return c.json({ error: 'Connect Telegram first, then set the bot name.' }, 409);
    const ownToken = ownBotTokenOf(conn.meta);
    if (ownToken) {
      try {
        await setTelegramBotBranding(displayName, aboutText, ownToken);
      } catch (err) {
        console.error('Telegram bot name failed', err instanceof Error ? err.message : 'unknown');
        return c.json(
          {
            error:
              'We could not update the bot on Telegram. Check the name and that your bot is still connected, then try again.',
          },
          502,
        );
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

// ── POST /branding/picture — use the saved logo as the own bot's picture ──────
telegramRoute.post('/branding/picture', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const ownToken = ownBotTokenOf((await findConnectionForPlatform(db, orgId, 'telegram'))?.meta);
  if (!ownToken) return c.json({ error: 'This needs your own Telegram bot.' }, 409);

  const logo = await readStoredLogo(db, orgId);
  if (!logo.ok) {
    return logo.reason === 'unreadable'
      ? c.json({ error: 'We could not read your saved logo. Try again.' }, 502)
      : c.json({ error: 'Upload your logo again, then use it for your bot.' }, 400);
  }
  if (!logo.isJpeg) return c.json({ error: 'Telegram needs a JPG picture. Upload your logo as a JPG.' }, 400);
  try {
    await setTelegramBotPicture(logo.bytes, ownToken);
  } catch (err) {
    console.error('Telegram picture failed', err instanceof Error ? err.message : 'unknown');
    return c.json({ error: 'Telegram did not accept the picture. Try again, or set it in BotFather.' }, 502);
  }
  return c.json({ ok: true });
});

// ── POST /connect-custom-bot — connect the organisation's own bot token ───────
telegramRoute.post(
  '/connect-custom-bot',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', z.object({ botToken: z.string().min(1) })),
  async (c) => {
    const orgId = c.get('orgId');
    const { botToken } = c.req.valid('json');
    const db = getDb();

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
