import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../db/index.js';
import { safeFetch } from '../lib/safe-fetch.js';
import { deadSlackChannel } from '../lib/send-errors.js';
import { attachmentNote, fileNameOf, type SendResult } from '../lib/send-result.js';

export const safeTitle = (title: string) =>
  title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const SECTION_LIMIT = 3000;

/** The message as blocks: its text in sections of at most 3,000 characters, then the Confirm button. */
export function confirmBlocks(text: string, ackToken: string | null) {
  const sections: { type: 'section'; text: { type: 'mrkdwn'; text: string } }[] = [];
  let rest = text;
  while (rest.length > 0) {
    let cut = Math.min(rest.length, SECTION_LIMIT);
    if (cut < rest.length) {
      const newline = rest.lastIndexOf('\n', cut);
      if (newline > 0) cut = newline;
    }
    const part = rest.slice(0, cut).trim();
    if (part) sections.push({ type: 'section', text: { type: 'mrkdwn', text: part } });
    rest = rest.slice(cut);
  }
  if (!ackToken)
    return [...sections, { type: 'context' as const, elements: [{ type: 'mrkdwn' as const, text: '✓ Confirmed' }] }];
  const actions = {
    type: 'actions' as const,
    elements: [
      {
        type: 'button' as const,
        text: { type: 'plain_text' as const, text: 'Confirm' },
        action_id: 'confirm_ack',
        value: ackToken,
        style: 'primary' as const,
      },
    ],
  };
  return [...sections, actions];
}

function slackCode(err: unknown): string | undefined {
  const code = ((err as { data?: { error?: unknown } } | null)?.data ?? {}).error;
  return typeof code === 'string' ? code : undefined;
}

function rateLimitError(err: unknown): Error | null {
  const { code, retryAfter } = (err ?? {}) as { code?: unknown; retryAfter?: unknown };
  if (code !== 'slack_webapi_rate_limited_error') return null;
  const seconds = Number(retryAfter);
  return new Error(
    Number.isFinite(seconds) && seconds > 0
      ? `Slack asked us to wait ${seconds} second${seconds === 1 ? '' : 's'} before sending again.`
      : 'Slack asked us to wait before sending again.',
  );
}

export async function sendSlackMessage(
  encryptedToken: string,
  channelExternalId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  branding?: { displayName?: string | null; logoUrl?: string | null },
  options?: { ackToken?: string | null },
): Promise<SendResult> {
  const token = decryptSecret(encryptedToken);
  const client = new WebClient(token, { rejectRateLimitedCalls: true });

  const title = safeTitle(payload.title);
  const text = title ? `*${title}*\n\n${payload.text}` : payload.text;

  const result = await client.chat
    .postMessage({
      channel: channelExternalId,
      text,
      mrkdwn: true,
      ...(options?.ackToken && { blocks: confirmBlocks(text, options.ackToken) }),
      ...(branding?.displayName && { username: branding.displayName }),
      ...(branding?.logoUrl && { icon_url: branding.logoUrl }),
    })
    .catch((err: unknown) => {
      throw rateLimitError(err) ?? deadSlackChannel(slackCode(err)) ?? err;
    });

  if (!result.ok) {
    throw deadSlackChannel(result.error) ?? new Error(`Slack send error: ${result.error}`);
  }

  const messageId = String(result.ts ?? '');

  const attachments = payload.attachmentUrls ?? [];
  const failed: string[] = [];
  for (const url of attachments) {
    try {
      const fileRes = await safeFetch(url, { maxBytes: 25_000_000, followRedirects: true });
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
