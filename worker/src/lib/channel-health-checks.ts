import { deadTelegramChat } from './send-errors.js';
import { makePacer } from './pace.js';
import { safeFetch } from './safe-fetch.js';
import { graphApiBase, readMetaError } from './whatsapp-graph.js';

/**
 * `unknown`: the platform did not give a clear answer, so the state must not change.
 * `unchecked`: the channel cannot be checked at all (the app lacks the permission), so only the token check counts.
 */
export type ChannelVerdict = 'healthy' | 'gone' | 'unknown' | 'unchecked';

const CHECK_TIMEOUT_MS = 10_000;
const SLACK_READ_SCOPES = ['channels:read', 'groups:read'];

const pace = makePacer(20);

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** `channel_not_found` also comes back for a private channel the app is not allowed to see, so it counts only when the app can read both kinds. */
function slackFailure(error: unknown, grantedScopes: string[]): ChannelVerdict {
  if (error === 'missing_scope') return 'unchecked';
  if (error !== 'channel_not_found') return 'unknown';
  return SLACK_READ_SCOPES.every((scope) => grantedScopes.includes(scope)) ? 'gone' : 'unchecked';
}

export async function checkSlackChannel(
  token: string,
  channelId: string,
  grantedScopes: string[] = [],
): Promise<ChannelVerdict> {
  try {
    await pace();
    const res = await fetch(`https://slack.com/api/conversations.info?channel=${encodeURIComponent(channelId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    const body = await readJson(res);
    if (!body) return 'unknown';
    if (body['ok'] === true) {
      return (body['channel'] as { is_archived?: boolean } | undefined)?.is_archived ? 'gone' : 'healthy';
    }
    return slackFailure(body['error'], grantedScopes);
  } catch {
    return 'unknown';
  }
}

export async function checkTelegramChat(botToken: string, chatId: string): Promise<ChannelVerdict> {
  try {
    await pace();
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`, {
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    const body = await readJson(res);
    if (!body) return 'unknown';
    if (body['ok'] === true) return 'healthy';
    const gone = deadTelegramChat(Number(body['error_code'] ?? 0), String(body['description'] ?? ''));
    return gone?.scope === 'channel' ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Asks Telegram whether the bot token still works. `revoked` only when Telegram says the token is rejected. */
export async function checkTelegramBot(botToken: string): Promise<'ok' | 'revoked' | 'unknown'> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    const body = await readJson(res);
    if (body?.['ok'] === true) return 'ok';
    return res.status === 401 || body?.['error_code'] === 401 ? 'revoked' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Asks Discord whether a bot token, or a webhook address, still works. `gone` only when Discord says it is rejected or
 * deleted; a rate limit, a server error or a timeout is `unknown`, so a working channel is not shown as disconnected.
 */
export async function checkDiscordToken(secret: string, mode: 'bot' | 'webhook' = 'bot'): Promise<DiscordVerdict> {
  try {
    await pace();
    const res =
      mode === 'webhook'
        ? await safeFetch(secret, { timeoutMs: CHECK_TIMEOUT_MS, maxBytes: 100_000 })
        : await fetch('https://discord.com/api/v10/users/@me', {
            headers: { Authorization: `Bot ${secret}` },
            signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
          });
    if (res.ok) return 'healthy';
    return res.status === 401 || (mode === 'webhook' && res.status === 404) ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}

export type DiscordVerdict = 'healthy' | 'gone' | 'unknown';

/**
 * Asks Meta whether the saved token still reaches the sending number. `gone` only when Meta rejects the token (HTTP 401 or
 * error code 190); a rate limit, a server error or a timeout is `unknown`, so a working number is not shown as disconnected.
 */
export async function checkWhatsAppNumber(token: string, phoneNumberId: string): Promise<DiscordVerdict> {
  try {
    await pace();
    const res = await fetch(`${graphApiBase()}/${phoneNumberId}?fields=id`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (res.ok) return 'healthy';
    if (res.status === 401) return 'gone';
    return (await readMetaError(res)).code === 190 ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}
