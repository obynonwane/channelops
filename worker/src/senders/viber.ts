import { decryptSecret } from '../db/index.js';

export async function sendViberMessage(
  encryptedToken: string,
  userId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  orgName?: string,
  ackUrl?: string | null,
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);
  const attachmentText =
    payload.attachmentUrls && payload.attachmentUrls.length > 0
      ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
      : '';
  const text = [payload.title, payload.text].filter(Boolean).join('\n\n') + attachmentText;
  const senderName = orgName ?? process.env['APP_NAME'] ?? 'ChannelOps';

  // When an ack URL is provided, send a Rich Message with a keyboard button
  type ViberBody = {
    receiver: string;
    type: string;
    text: string;
    sender: { name: string };
    keyboard?: Record<string, unknown>;
  };

  const body: ViberBody = {
    receiver: userId,
    type: 'text',
    text,
    sender: { name: senderName },
  };

  if (ackUrl) {
    body.keyboard = {
      Type: 'keyboard',
      DefaultHeight: false,
      Buttons: [
        {
          Columns: 6,
          Rows: 1,
          Text: 'Confirm receipt',
          TextSize: 'regular',
          ActionType: 'open-url',
          ActionBody: ackUrl,
          BgColor: '#C84000',
          TextVAlign: 'middle',
          TextHAlign: 'center',
          Silent: true,
        },
      ],
    };
  }

  const res = await fetch('https://chatapi.viber.com/pa/send_message', {
    method: 'POST',
    headers: {
      'X-Viber-Auth-Token': token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({ status_message: res.statusText }))) as { status_message?: string };
    throw new Error(`Viber send error ${res.status}: ${data.status_message ?? res.statusText}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['message_token'] ?? '') };
}
