import { decryptSecret } from '../db/index.js';

export async function sendLineMessage(
  encryptedToken: string,
  chatId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  orgName?: string
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);
  const prefix = orgName ? `[${orgName}]\n` : '';
  const attachmentText = payload.attachmentUrls && payload.attachmentUrls.length > 0
    ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
    : '';
  const text = prefix + [payload.title, payload.text].filter(Boolean).join('\n\n') + attachmentText;

  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      to: chatId,
      messages: [{ type: 'text', text }],
    }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({ message: res.statusText }))) as { message?: string };
    throw new Error(`Line send error ${res.status}: ${data.message ?? res.statusText}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const sentMessages = data['sentMessages'] as Array<Record<string, unknown>> | undefined;
  return { messageId: String(sentMessages?.[0]?.['id'] ?? '') };
}
