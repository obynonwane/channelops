import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../db/index.js';

export async function sendSlackMessage(
  encryptedToken: string,
  channelExternalId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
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

  const messageId = String(result.ts ?? '');

  // Upload files via Slack files API after the message
  if (payload.attachmentUrls && payload.attachmentUrls.length > 0) {
    for (const url of payload.attachmentUrls) {
      try {
        const fileRes = await fetch(url);
        if (!fileRes.ok) continue;
        const buffer = Buffer.from(await fileRes.arrayBuffer());
        const filename = url.split('/').pop() ?? 'attachment';
        await client.filesUploadV2({
          channel_id: channelExternalId,
          file: buffer,
          filename,
          initial_comment: '',
        });
      } catch {
        // File upload failure is non-fatal — message was already sent
      }
    }
  }

  return { messageId };
}
