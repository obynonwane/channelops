import { decryptSecret } from '../db/index.js';

export async function sendViberMessage(
  encryptedToken: string,
  userId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  orgName?: string
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);
  const attachmentText = payload.attachmentUrls && payload.attachmentUrls.length > 0
    ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
    : '';
  const text = [payload.title, payload.text].filter(Boolean).join('\n\n') + attachmentText;

  const res = await fetch('https://chatapi.viber.com/pa/send_message', {
    method: 'POST',
    headers: {
      'X-Viber-Auth-Token': token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      receiver: userId,
      type: 'text',
      text,
      sender: { name: orgName ?? process.env['APP_NAME'] ?? 'ChannelOps' },
    }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({ status_message: res.statusText }))) as { status_message?: string };
    throw new Error(`Viber send error ${res.status}: ${data.status_message ?? res.statusText}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['message_token'] ?? '') };
}
