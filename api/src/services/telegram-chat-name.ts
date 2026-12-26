import type { Db } from '../db/index.js';
import { botTokenFor, telegramBotOfOrg } from './telegram-bot-choice.js';
import { checkChats, type ChatResult } from './telegram-bring-bot.js';

export type ChatNameResult = { ok: true; chat: ChatResult } | { ok: false; status: 404 | 503; error: string };

/** What Telegram calls a chat, and whether the chosen bot can post there, so the add form can fill the name in. */
export async function lookUpChatName(
  db: Db,
  orgId: string,
  input: { chatId: string; connectionId?: string | undefined },
): Promise<ChatNameResult> {
  if (input.connectionId && !(await telegramBotOfOrg(db, orgId, input.connectionId))) {
    return { ok: false, status: 404, error: 'We could not find that bot.' };
  }
  const token = await botTokenFor(db, orgId, input.connectionId).catch(() => null);
  if (!token) return { ok: false, status: 503, error: 'Telegram bot is not configured on this server.' };
  const [chat] = await checkChats(orgId, token, [{ chatId: input.chatId }]);
  return chat ? { ok: true, chat } : { ok: false, status: 503, error: 'Telegram did not answer.' };
}
