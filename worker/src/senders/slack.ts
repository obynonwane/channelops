import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../db/index.js';

export async function sendSlackMessage(
  encryptedToken: string,
  channelExternalId: string,
  payload: { title: string; text: string },
  branding?: { displayName?: string | null; logoUrl?: string | null }
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);
  const client = new WebClient(token);

  const text = payload.title
    ? `*${payload.title}*\n\n${payload.text}`
    : payload.text;

  const result = await client.chat.postMessage({
    channel: channelExternalId,
    text,
    mrkdwn: true,
    ...(branding?.displayName && { username: branding.displayName }),
    ...(branding?.logoUrl && { icon_url: branding.logoUrl }),
  });

  if (!result.ok) {
    throw new Error(`Slack send error: ${result.error}`);
  }

  return { messageId: String(result.ts ?? '') };
}
