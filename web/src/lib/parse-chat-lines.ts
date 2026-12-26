import type { BringChat } from './bring-bot-api';

export const MAX_CHANNELS = 30;
const CHAT_ID = /^(-?\d+|@[A-Za-z0-9_]{4,})$/;

/** One chat per line: the chat ID, then optionally a comma and a name. A line that is not a chat ID is reported, not guessed at. */
export function parseChatLines(text: string): { chats: BringChat[]; problems: string[] } {
  const chats: BringChat[] = [];
  const problems: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const comma = line.indexOf(',');
    const chatId = (comma === -1 ? line : line.slice(0, comma)).trim();
    const name = comma === -1 ? '' : line.slice(comma + 1).trim();
    if (!CHAT_ID.test(chatId)) {
      problems.push(`"${line}" is not a chat ID. A chat ID looks like -1001234567890.`);
    } else {
      chats.push(name ? { chatId, name } : { chatId });
    }
  }
  return { chats, problems };
}
