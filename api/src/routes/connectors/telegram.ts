import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, inArray } from 'drizzle-orm';
import { getDb } from '../../database.js';
import { platformConnections, channels, channelHealth, users, orgs } from '../../db/index.js';
import { orgContext } from '../../middleware/org-context.js';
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
} from '../../services/telegram-connector.js';
import type { HonoEnv } from '../../hono-types.js';
import { apiPublicUrl } from '../../lib/public-url.js';
import { encryptSecret } from '../../lib/secrets.js';

export const telegramRoute = new Hono<HonoEnv>();

const API_BASE = apiPublicUrl();

// ── GET /connections — list org's Telegram channels ──────────────────────────
telegramRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const conns = await db
    .select({ id: platformConnections.id, name: platformConnections.name, meta: platformConnections.meta })
    .from(platformConnections)
    .where(and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram')));

  // Attach channel count
  const result = await Promise.all(
    conns.map(async (conn) => {
      const chans = await db
        .select({ id: channels.id, name: channels.name, env: channels.env, externalId: channels.externalId })
        .from(channels)
        .where(eq(channels.platformConnectionId, conn.id));
      return { ...conn, channels: chans };
    }),
  );

  return c.json({ connections: result });
});

// ── GET /bot-info — shared bot username (shown in UI instructions) ────────────
telegramRoute.get('/bot-info', orgContext, async (c) => {
  try {
    const info = await getSharedBotInfo();
    return c.json({ botUsername: info.username, startgroupBase: `https://t.me/${info.username}?startgroup=` });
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

    let botUsername: string;
    try {
      ({ username: botUsername } = await getSharedBotInfo());
    } catch {
      return c.json({ error: 'Telegram bot is not configured on this server.' }, 503);
    }

    // Fetch the operator's email for group-detected notification
    const db = getDb();
    const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { email: true } });
    const notifyEmail = user?.email ?? null;

    const code = createInviteSession(orgId, spaceId ?? null, notifyEmail);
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
    const channel = await db.query.channels.findFirst({
      where: eq(channels.id, session.detectedChannelId),
    });
    return c.json({ detected: true, channel });
  }

  return c.json({ detected: false, expired: false });
});

// ── POST /webhook — Telegram pushes all updates here (single shared bot) ──────
telegramRoute.post('/webhook', async (c) => {
  const update = (await c.req.json()) as Record<string, unknown>;
  const db = getDb();

  // Auto-detect group when bot receives /start <code> message
  const message = update['message'] as Record<string, unknown> | undefined;
  if (message) {
    const text = typeof message['text'] === 'string' ? message['text'] : '';
    const chat = message['chat'] as Record<string, unknown> | undefined;
    const from = message['from'] as Record<string, unknown> | undefined;
    const chatId = String(chat?.['id'] ?? '');
    const chatTitle = String(chat?.['title'] ?? chat?.['first_name'] ?? '');
    const chatType = String(chat?.['type'] ?? '');
    const msgId = String(message['message_id'] ?? '');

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
      // Look up all Telegram platform connections and find matching channel
      const allConns = await db
        .select({ id: platformConnections.id, orgId: platformConnections.orgId })
        .from(platformConnections)
        .where(eq(platformConnections.platform, 'telegram'));

      for (const conn of allConns) {
        const chan = await db.query.channels.findFirst({
          where: and(eq(channels.platformConnectionId, conn.id), eq(channels.externalId, chatId)),
        });
        if (!chan || !chan.monitor) continue;

        const { ingestMessage } = await import('../../services/monitoring.js');
        await ingestMessage(db, {
          orgId: conn.orgId,
          platform: 'telegram',
          externalChannelId: chatId,
          externalMsgId: msgId,
          senderId: String(from?.['id'] ?? ''),
          senderName:
            [from?.['first_name'], from?.['last_name']].filter(Boolean).join(' ') || String(from?.['username'] ?? ''),
          body: text,
        });
        break;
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
      const allConns = await db
        .select({ id: platformConnections.id })
        .from(platformConnections)
        .where(eq(platformConnections.platform, 'telegram'));

      for (const conn of allConns) {
        const chan = await db.query.channels.findFirst({
          where: and(eq(channels.platformConnectionId, conn.id), eq(channels.externalId, chatId)),
        });
        if (chan) {
          await db
            .update(channelHealth)
            .set({ status: 'disconnected', disconnectedAt: new Date() })
            .where(eq(channelHealth.channelId, chan.id));
        }
      }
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

  const conn = await db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram')),
  });
  if (!conn) return c.json({ error: 'No Telegram connection found' }, 404);

  const chan = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.platformConnectionId, conn.id)),
  });
  if (!chan) return c.json({ error: 'Channel not found' }, 404);

  await db
    .update(channelHealth)
    .set({ status: 'disconnected', disconnectedAt: new Date() })
    .where(eq(channelHealth.channelId, chan.id));

  return c.json({ ok: true });
});

// ── GET /setup-webhook — one-time admin call to register webhook with Telegram ─
telegramRoute.get('/setup-webhook', async (c) => {
  // Simple secret check so this can't be called by anyone
  const secret = c.req.header('x-admin-key');
  if (secret !== process.env['ADMIN_API_KEY']) return c.json({ error: 'Forbidden' }, 403);

  try {
    const result = await telegramApi('setWebhook', {
      url: `${API_BASE}/webhooks/telegram`,
      allowed_updates: ['message', 'my_chat_member'],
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

  const orgRow = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { plan: true } });
  const plan = orgRow?.plan ?? 'starter';
  if (!['growth', 'scale', 'enterprise'].includes(plan)) {
    return c.json({ error: 'Bot branding requires the Growth plan or higher.' }, 403);
  }

  const conn = await db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram')),
  });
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

    const orgRow = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { plan: true } });
    const plan = orgRow?.plan ?? 'starter';
    if (!['growth', 'scale', 'enterprise'].includes(plan)) {
      return c.json({ error: 'Bot branding requires the Growth plan or higher.' }, 403);
    }

    try {
      await setTelegramBotBranding(displayName, aboutText);
    } catch (err) {
      return c.json({ error: `Failed to update bot name: ${String(err)}` }, 502);
    }

    const conn = await db.query.platformConnections.findFirst({
      where: and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram')),
    });
    if (conn) {
      const meta = (conn.meta ?? {}) as Record<string, string>;
      await db
        .update(platformConnections)
        .set({ meta: { ...meta, brandDisplayName: displayName, brandAboutText: aboutText } })
        .where(eq(platformConnections.id, conn.id));
    }

    return c.json({ ok: true });
  },
);

// ── POST /connect-custom-bot — Scale/Enterprise only custom bot token ──────────
telegramRoute.post(
  '/connect-custom-bot',
  orgContext,
  zValidator('json', z.object({ botToken: z.string().min(1) })),
  async (c) => {
    const orgId = c.get('orgId');
    const { botToken } = c.req.valid('json');
    const db = getDb();

    const orgRow = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { plan: true } });
    const plan = orgRow?.plan ?? 'starter';
    if (!['scale', 'enterprise'].includes(plan)) {
      return c.json({ error: 'Custom bot tokens require the Scale or Enterprise plan.' }, 403);
    }

    // Validate token by calling getMe
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = (await res.json()) as Record<string, unknown>;
    if (!data['ok']) {
      return c.json({ error: 'Invalid bot token — could not verify with Telegram.' }, 400);
    }
    const result = data['result'] as Record<string, unknown>;
    const botUsername = String(result['username'] ?? '');

    const existing = await db.query.platformConnections.findFirst({
      where: and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram')),
    });

    const encryptedToken = encryptSecret(botToken);

    if (existing) {
      const meta = (existing.meta ?? {}) as Record<string, string>;
      await db
        .update(platformConnections)
        .set({ meta: { ...meta, customBotToken: encryptedToken, botUsername }, name: `@${botUsername}` })
        .where(eq(platformConnections.id, existing.id));
      return c.json({ connectionId: existing.id, botUsername });
    }

    const { createPlatformConnection } = await import('../../repositories/platform-connections.js');
    const conn = await createPlatformConnection(db, {
      orgId,
      platform: 'telegram',
      name: `@${botUsername}`,
      status: 'active',
      meta: { sharedBot: false, botUsername, customBotToken: encryptedToken },
    });
    return c.json({ connectionId: conn.id, botUsername }, 201);
  },
);

// Re-export for app.ts webhook handler (no auth, called by Telegram directly)
export { telegramRoute as telegramConnectorRoute };

// suppress unused import
void inArray;
