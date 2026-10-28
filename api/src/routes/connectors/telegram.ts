import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, sql } from 'drizzle-orm';
import { getDb } from '../../database.js';
import { platformConnections, channels, monitoredMessages } from '../../db/index.js';
import { orgContext } from '../../middleware/org-context.js';
import {
  connectTelegramBot,
  addTelegramChannel,
} from '../../services/telegram-connector.js';
import type { HonoEnv } from '../../hono-types.js';

export const telegramRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  botToken: z.string().min(20),
});

const addChannelSchema = z.object({
  connectionId: z.string().uuid(),
  chatId: z.string().min(1),
  chatName: z.string().min(1),
  env: z.enum(['live', 'test']).default('live'),
});

// Connect a Telegram bot by token.
telegramRoute.post(
  '/connect',
  orgContext,
  zValidator('json', connectSchema),
  async c => {
    const orgId = c.get('orgId');
    const { botToken } = c.req.valid('json');
    const db = getDb();

    try {
      const result = await connectTelegramBot(db, botToken, orgId);
      return c.json(result, 201);
    } catch (err) {
      return c.json({ error: String(err) }, 400);
    }
  }
);

// Register a Telegram group as a channel.
telegramRoute.post(
  '/channels',
  orgContext,
  zValidator('json', addChannelSchema),
  async c => {
    const orgId = c.get('orgId');
    const { connectionId, chatId, chatName, env } = c.req.valid('json');
    const db = getDb();

    const channel = await addTelegramChannel(
      db,
      connectionId,
      orgId,
      chatId,
      chatName,
      env
    );
    return c.json({ channel }, 201);
  }
);

// Telegram sends events here via webhook.
// Token in the URL is the plain bot token; we match it to a platform_connection via stored webhookUrl.
telegramRoute.post('/webhook/:token', async c => {
  const token = c.req.param('token');
  const db = getDb();

  let update: Record<string, unknown>;
  try {
    update = await c.req.json() as Record<string, unknown>;
  } catch {
    return c.json({ ok: true });
  }

  // Identify the connection by its stored webhookUrl (contains the raw token as last path segment)
  const [connection] = await db
    .select({ id: platformConnections.id, orgId: platformConnections.orgId })
    .from(platformConnections)
    .where(
      and(
        eq(platformConnections.platform, 'telegram'),
        sql`${platformConnections.meta}->>'webhookUrl' LIKE ${'%/' + token}`
      )
    )
    .limit(1);

  if (!connection) return c.json({ ok: true }); // unknown token — silently ignore

  const message = update['message'] as Record<string, unknown> | undefined;
  if (!message) return c.json({ ok: true }); // callback_query or other update type

  const chat = message['chat'] as Record<string, unknown> | undefined;
  const from = message['from'] as Record<string, unknown> | undefined;
  const text = message['text'];
  if (!chat || typeof text !== 'string' || !text.trim()) return c.json({ ok: true });

  const chatId = String(chat['id'] ?? '');
  const messageId = String(message['message_id'] ?? '');

  // Look up the channel by externalId
  const [channel] = await db
    .select({ id: channels.id, orgId: channels.orgId, monitor: channels.monitor })
    .from(channels)
    .where(
      and(
        eq(channels.platformConnectionId, connection.id),
        eq(channels.externalId, chatId)
      )
    )
    .limit(1);

  if (!channel || !channel.monitor) return c.json({ ok: true });

  const senderName = [from?.['first_name'], from?.['last_name']].filter(Boolean).join(' ') || from?.['username'] as string | undefined;
  const senderId = from?.['id'] ? String(from['id']) : undefined;

  await db.insert(monitoredMessages).values({
    orgId: channel.orgId,
    channelId: channel.id,
    externalMsgId: messageId,
    senderId: senderId ?? null,
    senderName: senderName ?? null,
    body: text.trim(),
    status: 'pending',
    priority: 'normal',
  });

  return c.json({ ok: true });
});
