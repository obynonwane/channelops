import type { BringChat } from './bring-bot-api';

export const MAX_CHANNELS = 30;
const CHAT_ID = /^(-?\d+|@[A-Za-z0-9_]{4,})$/;

export const isChatId = (value: string) => CHAT_ID.test(value.trim());

export type ChannelRow = { key: number; chatId: string; name: string; auto?: boolean };

export const emptyRow = (key: number): ChannelRow => ({ key, chatId: '', name: '' });

/** Lines pasted into a Chat ID box, one chat each. A line may carry a name after a comma, as copied from a list. */
export function rowsFromPaste(text: string, nextKey: number): ChannelRow[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      const comma = line.indexOf(',');
      const chatId = (comma === -1 ? line : line.slice(0, comma)).trim();
      return { key: nextKey + i, chatId, name: comma === -1 ? '' : line.slice(comma + 1).trim() };
    });
}

/** The rows that have a chat ID, ready to send, and a plain sentence for each entry that is not a chat ID. */
export function chatsOf(rows: ChannelRow[]): { chats: BringChat[]; problems: string[] } {
  const chats: BringChat[] = [];
  const problems: string[] = [];
  for (const row of rows) {
    const chatId = row.chatId.trim();
    const name = row.name.trim();
    if (!chatId) continue;
    if (!isChatId(chatId)) problems.push(`"${chatId}" is not a chat ID. A chat ID looks like -1001234567890.`);
    else if (!name) problems.push(`Add a name for ${chatId}. It is filled in when Telegram can see the chat.`);
    else chats.push({ chatId, name });
  }
  return { chats, problems };
}
