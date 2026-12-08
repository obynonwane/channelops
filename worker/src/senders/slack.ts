import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../db/index.js';
import { attachmentNote, fileNameOf, type SendResult } from '../lib/send-result.js';

export async function sendSlackMessage(
  encryptedToken: string,
  channelExternalId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  branding?: { displayName?: string | null; logoUrl?: string | null },
): Promise<SendResult> {
  const token = decryptSecret(encryptedToken);
  const client = new WebClient(token);

  const text = payload.title ? `*${payload.title}*\n\n${payload.text}` : payload.text;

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

  const attachments = payload.attachmentUrls ?? [];
  const failed: string[] = [];
  for (const url of attachments) {
    try {
      const fileRes = await fetch(url);
      if (!fileRes.ok) {
        failed.push(fileNameOf(url));
        continue;
      }
      const buffer = Buffer.from(await fileRes.arrayBuffer());
      await client.filesUploadV2({
        channel_id: channelExternalId,
        file: buffer,
        filename: fileNameOf(url),
        initial_comment: '',
      });
    } catch {
      failed.push(fileNameOf(url));
    }
  }

  const note = attachmentNote(failed, attachments.length);
  return { messageId, ...(note && { note }) };
}
