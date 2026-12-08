import { deadTelegramChat } from './send-errors.js';
import { makePacer } from './pace.js';

/** `unknown` means the platform did not give a clear answer, so the state must not change. */
export type ChannelVerdict = 'healthy' | 'gone' | 'unknown';

const pace = makePacer(20);

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function checkSlackChannel(token: string, channelId: string): Promise<ChannelVerdict> {
  try {
    await pace();
    const res = await fetch(`https://slack.com/api/conversations.info?channel=${encodeURIComponent(channelId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await readJson(res);
    if (!body) return 'unknown';
    if (body['ok'] === true) {
      return (body['channel'] as { is_archived?: boolean } | undefined)?.is_archived ? 'gone' : 'healthy';
    }
    return body['error'] === 'channel_not_found' ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function checkTelegramChat(botToken: string, chatId: string): Promise<ChannelVerdict> {
  try {
    await pace();
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`);
    const body = await readJson(res);
    if (!body) return 'unknown';
    if (body['ok'] === true) return 'healthy';
    const gone = deadTelegramChat(Number(body['error_code'] ?? 0), String(body['description'] ?? ''));
    return gone ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}
