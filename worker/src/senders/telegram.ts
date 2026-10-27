import { decryptSecret } from '../db/index.js';

export async function sendTelegramMessage(
  encryptedToken: string,
  chatId: string,
  payload: { title: string; text: string }
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);

  const text = payload.title
    ? `<b>${escapeHtml(payload.title)}</b>\n\n${payload.text}`
    : payload.text;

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
