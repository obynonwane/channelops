/**
 * The Confirm button on a Telegram announcement. The button carries the partner's confirmation token as `ack:<token>`
 * (Telegram allows 64 bytes; the token is 32 characters). A tap confirms the partner only when it comes from one of that
 * partner's own groups, so a token copied into another chat does nothing.
 */
import { getAckByTokenAcrossOrgs, markAckAcknowledgedByToken } from '../repositories/ack.js';
import { listChannelsOnPlatformAcrossOrgs } from '../repositories/channels.js';
import { handleCustomBotUpdate, telegramApi, type CustomBot } from './telegram-connector.js';
import type { Db } from '../db/index.js';

const ACK_PREFIX = 'ack:';

/** The bot that received the tap. Omitted for the shared bot. */
export interface AckBot {
  token: string;
  connectionId: string;
}

function asText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

async function tellTelegram(method: string, body: Record<string, unknown>, bot?: AckBot): Promise<void> {
  try {
    await telegramApi(method, body, bot?.token);
  } catch {
    // The tap is already recorded or refused; a failed reply must not make Telegram resend it.
  }
}

async function belongsToChat(db: Db, partnerId: string, chatId: string, bot?: AckBot): Promise<boolean> {
  const chans = await listChannelsOnPlatformAcrossOrgs(db, 'telegram', chatId);
  return chans.some((ch) => ch.partnerId === partnerId && (!bot || ch.platformConnectionId === bot.connectionId));
}

export async function handleTelegramCallbackQuery(db: Db, query: Record<string, unknown>, bot?: AckBot): Promise<void> {
  const data = asText(query['data']);
  const queryId = asText(query['id']);
  if (!queryId) return;
  if (!data.startsWith(ACK_PREFIX)) {
    await tellTelegram('answerCallbackQuery', { callback_query_id: queryId }, bot);
    return;
  }

  const message = (query['message'] ?? {}) as Record<string, unknown>;
  const chatId = asText(((message['chat'] ?? {}) as Record<string, unknown>)['id']);
  const answer = (text: string) => tellTelegram('answerCallbackQuery', { callback_query_id: queryId, text }, bot);

  const token = data.slice(ACK_PREFIX.length);
  const ack = await getAckByTokenAcrossOrgs(db, token);
  if (!ack || !chatId || !(await belongsToChat(db, ack.partnerId, chatId, bot))) {
    await answer('This confirmation is no longer valid.');
    return;
  }
  if (ack.status === 'acknowledged') {
    await answer('Already confirmed. Thank you.');
    return;
  }

  await markAckAcknowledgedByToken(db, token, 'telegram');
  await answer('Thank you, confirmed.');
  await tellTelegram(
    'editMessageReplyMarkup',
    {
      chat_id: Number(chatId),
      message_id: message['message_id'],
      reply_markup: { inline_keyboard: [[{ text: '✓ Confirmed', callback_data: 'done' }]] },
    },
    bot,
  );
}

/** An update sent to an organisation's own bot: a tap on Confirm, or anything else it can receive. */
export async function handleOwnBotUpdate(db: Db, bot: CustomBot, update: Record<string, unknown>): Promise<void> {
  const query = update['callback_query'] as Record<string, unknown> | undefined;
  if (query) await handleTelegramCallbackQuery(db, query, { token: bot.token, connectionId: bot.connectionId });
  else await handleCustomBotUpdate(db, bot, update);
}
