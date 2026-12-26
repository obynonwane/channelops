import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { callerOf } from '../../lib/space-access.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { bringBot, checkChats, inspectBot } from '../../services/telegram-bring-bot.js';
import { lookUpChatName } from '../../services/telegram-chat-name.js';
import type { HonoEnv } from '../../hono-types.js';

const MAX_CHATS = 30;
const token = z.string().trim().min(1);
const chats = z
  .array(
    z.object({
      chatId: z.string().trim().min(1).max(40),
      name: z.string().trim().max(100).optional(),
    }),
  )
  .min(1, 'Add at least one chat ID.')
  .max(MAX_CHATS, `Add up to ${MAX_CHATS} channels at a time.`);

const namedChats = z
  .array(
    z.object({
      chatId: z.string().trim().min(1).max(40),
      name: z.string().trim().min(1, 'Add a name for each channel.').max(100),
    }),
  )
  .min(1, 'Add at least one chat ID.')
  .max(MAX_CHATS, `Add up to ${MAX_CHATS} channels at a time.`);

export const telegramBringRoute = new Hono<HonoEnv>();
telegramBringRoute.use('*', orgContext, requireConnectorAdmin);

telegramBringRoute.post('/inspect', zValidator('json', z.object({ botToken: token })), async (c) => {
  const result = await inspectBot(getDb(), c.get('orgId'), c.req.valid('json').botToken);
  return result.ok ? c.json(result) : c.json({ error: result.error }, result.status);
});

telegramBringRoute.post('/check', zValidator('json', z.object({ botToken: token, chats })), async (c) => {
  const body = c.req.valid('json');
  return c.json({ results: await checkChats(c.get('orgId'), body.botToken, body.chats) });
});

telegramBringRoute.post(
  '/chat-name',
  zValidator(
    'json',
    z.object({ chatId: z.string().trim().min(1).max(40), connectionId: z.string().uuid().optional() }),
  ),
  async (c) => {
    const result = await lookUpChatName(getDb(), c.get('orgId'), c.req.valid('json'));
    return result.ok ? c.json(result.chat) : c.json({ error: result.error }, result.status);
  },
);

telegramBringRoute.post(
  '/commit',
  zValidator(
    'json',
    z.object({
      botToken: token,
      chats: namedChats,
      env: z.enum(['live', 'test']).default('live'),
      audience: z.string().trim().max(60).optional(),
      spaceId: z.string().uuid().optional(),
      testText: z.string().trim().min(1).max(300).optional(),
    }),
  ),
  async (c) => {
    const { botToken, ...rest } = c.req.valid('json');
    const result = await bringBot(getDb(), callerOf(c), { token: botToken, ...rest });
    return result.ok ? c.json(result, 201) : c.json({ error: result.error }, result.status);
  },
);
