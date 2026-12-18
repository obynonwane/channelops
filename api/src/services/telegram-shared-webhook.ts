import { registerSharedWebhook } from './telegram-connector.js';

/*
 * Registers the shared bot's webhook at start so every deploy points Telegram at the current address and secret.
 * Telegram keeps one webhook per bot, so only a production build registers it, and each environment needs its own bot.
 * Never throws: a Telegram outage must not stop the API from starting.
 */

function webhookStartBlocker(token: string | undefined, secret: string | undefined, apiBaseUrl: string): string | null {
  if (!token || !secret) return 'set both TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET';
  if (process.env['NODE_ENV'] !== 'production') return '';
  if (!apiBaseUrl.startsWith('https://')) return 'APP_URL must be an https address';
  return null;
}

/** See the file comment. */
export async function registerSharedWebhookOnStart(apiBaseUrl: string): Promise<'registered' | 'skipped' | 'failed'> {
  const token = process.env['TELEGRAM_BOT_TOKEN'];
  const secret = process.env['TELEGRAM_WEBHOOK_SECRET'];
  if (!token && !secret) return 'skipped';
  const blocker = webhookStartBlocker(token, secret, apiBaseUrl);
  if (blocker !== null) {
    if (blocker) console.warn(`[telegram] shared bot webhook not registered: ${blocker}`);
    return 'skipped';
  }
  try {
    await registerSharedWebhook(apiBaseUrl.replace(/\/+$/, ''));
    console.log('[telegram] shared bot webhook registered');
    return 'registered';
  } catch (err) {
    const reason = err instanceof Error ? err.message.split(token ?? '').join('[token]') : 'unknown error';
    console.error('[telegram] could not register the shared bot webhook:', reason);
    return 'failed';
  }
}
