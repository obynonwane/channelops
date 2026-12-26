import { telegramApi } from './telegram-connector.js';

type Ask = typeof telegramApi;
export type ChatCheck = { ok: true } | { ok: false; reason: string };

const NOT_FOUND = 'We could not find that chat. Check the chat ID, and that the bot has been added to it.';
const NOT_IN_CHAT = 'The bot is not in that chat yet. Add it first, then try again.';
const CANNOT_POST =
  'The bot is in that channel but cannot post. Make it an administrator with permission to post messages.';

const IN_CHAT = ['creator', 'administrator', 'member', 'restricted'];

function canPostInChannel(member: Record<string, unknown>): boolean {
  const status = String(member['status'] ?? '');
  return status === 'creator' || (status === 'administrator' && member['can_post_messages'] !== false);
}

type Member = Record<string, unknown>;

async function askChat(ask: Ask, token: string, chatId: string): Promise<{ type: string } | ChatCheck | null> {
  const chat = await ask('getChat', { chat_id: chatId }, token);
  if (chat['ok']) return { type: String((chat['result'] as Member | undefined)?.['type'] ?? '') };
  if (/chat not found/i.test(String(chat['description'] ?? ''))) return { ok: false, reason: NOT_FOUND };
  return chat['error_code'] === 403 ? { ok: false, reason: NOT_IN_CHAT } : null;
}

function judge(type: string, member: Member): ChatCheck {
  if (!IN_CHAT.includes(String(member['status'] ?? ''))) return { ok: false, reason: NOT_IN_CHAT };
  return type === 'channel' && !canPostInChannel(member) ? { ok: false, reason: CANNOT_POST } : { ok: true };
}

/**
 * Asks Telegram whether the bot can reach the chat: in a group it must be a member, in a channel an administrator who can
 * post. Only a definite answer refuses; when Telegram cannot be reached nothing is known and the chat is let through.
 */
export async function checkBotCanPost(token: string, chatId: string, ask: Ask = telegramApi): Promise<ChatCheck> {
  const botId = token.split(':')[0];
  if (!botId || !/^\d+$/.test(botId)) return { ok: true };
  try {
    const chat = await askChat(ask, token, chatId);
    if (!chat) return { ok: true };
    if ('ok' in chat) return chat;
    const answer = await ask('getChatMember', { chat_id: chatId, user_id: Number(botId) }, token);
    return answer['ok'] ? judge(chat.type, answer['result'] as Member) : { ok: true };
  } catch {
    return { ok: true };
  }
}
