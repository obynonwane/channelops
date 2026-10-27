import { decryptSecret } from '../db/index.js';

export async function sendDiscordMessage(
  encryptedToken: string,
  channelExternalId: string,
  payload: { title: string; text: string }
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);

  const content = payload.title
    ? `**${payload.title}**\n\n${payload.text}`
    : payload.text;

  const res = await fetch(
    `https://discord.com/api/v10/channels/${channelExternalId}/messages`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bot ${token}`,
      },
      body: JSON.stringify({ content }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Discord send error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['id'] ?? '') };
}
