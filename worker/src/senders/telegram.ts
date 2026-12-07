import { decryptSecret } from '../db/index.js';

export async function sendTelegramMessage(
  encryptedToken: string | undefined,
  chatId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  branding?: { displayName?: string | null },
  options?: { ackToken?: string | null },
): Promise<{ messageId: string }> {
  // Shared-bot model: no per-org encrypted token — use the server env var.
  const token = encryptedToken ? decryptSecret(encryptedToken) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');

  const orgPrefix = branding?.displayName ? `<b>${escapeHtml(branding.displayName)}</b>\n` : '';
  const text = payload.title
    ? `${orgPrefix}<b>${escapeHtml(payload.title)}</b>\n\n${payload.text}`
    : `${orgPrefix}${payload.text}`;

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      ...(options?.ackToken && {
        reply_markup: { inline_keyboard: [[{ text: 'Confirm', callback_data: `ack:${options.ackToken}` }]] },
      }),
    }),
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (!data['ok']) {
    throw new Error(`Telegram send error: ${String(data['description'])}`);
  }

  const message = data['result'] as Record<string, unknown>;
  const messageId = String(message['message_id']);

  // Send attachments as documents/photos after the text message
  if (payload.attachmentUrls && payload.attachmentUrls.length > 0) {
    for (const url of payload.attachmentUrls) {
      try {
        const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(url);
        const method = isImage ? 'sendPhoto' : 'sendDocument';
        const field = isImage ? 'photo' : 'document';
        await fetch(`https://api.telegram.org/bot${token}/${method}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, [field]: url }),
        });
      } catch {
        // Non-fatal
      }
    }
  }

  return { messageId };
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
