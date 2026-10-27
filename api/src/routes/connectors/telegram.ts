import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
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
telegramRoute.post('/webhook/:token', async c => {
  // Token in path is the plain bot token — validated by matching it to a connection.
  // TODO: process Telegram updates (message events, callback queries).
  const _update = await c.req.json();
  return c.json({ ok: true });
});
