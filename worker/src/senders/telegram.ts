import { decryptSecret } from '../db/index.js';

export async function sendTelegramMessage(
  encryptedToken: string,
  chatId: string,
  payload: { title: string; text: string },
  branding?: { displayName?: string | null }
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);

  const orgPrefix = branding?.displayName ? `<b>${escapeHtml(branding.displayName)}</b>\n` : '';
  const text = payload.title
    ? `${orgPrefix}<b>${escapeHtml(payload.title)}</b>\n\n${payload.text}`
    : `${orgPrefix}${payload.text}`;

  const res = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
      }),
    }
  );

  const data = (await res.json()) as Record<string, unknown>;
  if (!data['ok']) {
    throw new Error(`Telegram send error: ${String(data['description'])}`);
  }

  const message = data['result'] as Record<string, unknown>;
  return { messageId: String(message['message_id']) };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
