/**
 * Telegram connector — bot token registration and webhook setup.
 * No OAuth; operator provides the bot token from BotFather.
 * Actual message sending happens in the worker.
 */

import { encryptSecret } from '../db/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const WEBHOOK_BASE =
  process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function telegramApi(
  token: string,
  method: string,
  body?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const url = `https://api.telegram.org/bot${token}/${method}`;
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  });
  return res.json() as Promise<Record<string, unknown>>;
}

export async function connectTelegramBot(
  db: Db,
  botToken: string,
  orgId: string
): Promise<{ connectionId: string }> {
  // Verify the bot token by fetching bot info.
  const meData = await telegramApi(botToken, 'getMe');
  if (!meData['ok']) {
    throw new Error(`Invalid Telegram bot token: ${String(meData['description'])}`);
  }

  const bot = meData['result'] as Record<string, unknown>;
  const botId = String(bot['id']);
  const botUsername = String(bot['username']);

  const webhookUrl = `${WEBHOOK_BASE}/webhooks/telegram/${botToken}`;

  // Register webhook with Telegram.
  const hookResult = await telegramApi(botToken, 'setWebhook', {
    url: webhookUrl,
    allowed_updates: ['message', 'callback_query'],
  });

  if (!hookResult['ok']) {
    throw new Error(`Failed to set webhook: ${String(hookResult['description'])}`);
  }

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'telegram',
    name: `@${botUsername}`,
    status: 'active',
    meta: {
      botId,
      botUsername,
      webhookUrl,
      token: encryptSecret(botToken),
    },
  });

  return { connectionId: connection.id };
}

/**
 * Register a Telegram group/channel as a ChannelOps channel.
 * The operator provides the Telegram chat_id (found by sending a message to the bot
 * and reading the update, or using @userinfobot in the group).
 */
export async function addTelegramChannel(
  db: Db,
  connectionId: string,
  orgId: string,
  chatId: string,
  chatName: string,
  env: 'live' | 'test' = 'live'
) {
  return upsertChannel(db, {
    orgId,
    platformConnectionId: connectionId,
    platform: 'telegram',
    externalId: chatId,
    name: chatName,
    env,
  });
}
