import { decryptSecret } from '../db/index.js';

export async function sendDiscordMessage(
  encryptedToken: string,
  channelExternalId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] }
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);

  const content = payload.title
    ? `**${payload.title}**\n\n${payload.text}`
    : payload.text;

  const attachments = payload.attachmentUrls ?? [];

  let res: Response;
  if (attachments.length > 0) {
    // Send with file attachments using multipart
    const form = new FormData();
    form.append('payload_json', JSON.stringify({ content }));
    let idx = 0;
    for (const url of attachments) {
      try {
        const fileRes = await fetch(url);
        if (!fileRes.ok) continue;
        const blob = await fileRes.blob();
        const filename = url.split('/').pop() ?? `attachment_${idx}`;
        form.append(`files[${idx}]`, blob, filename);
        idx++;
      } catch {
        // Skip failed downloads
      }
    }
    res = await fetch(
      `https://discord.com/api/v10/channels/${channelExternalId}/messages`,
      { method: 'POST', headers: { Authorization: `Bot ${token}` }, body: form }
    );
  } else {
    res = await fetch(
      `https://discord.com/api/v10/channels/${channelExternalId}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bot ${token}` },
        body: JSON.stringify({ content }),
      }
    );
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Discord send error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['id'] ?? '') };
}
