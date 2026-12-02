import { safeFetch } from '../lib/safe-fetch.js';
import crypto from 'node:crypto';
import { refreshGoogleToken } from '../lib/refresh-oauth-token.js';

type SendPayload = { title: string; text: string; attachmentUrls?: string[] };

/**
 * Build a Google Chat Card v2 payload.
 */
function buildCard(payload: SendPayload): object {
  const widgets: object[] = [];

  if (payload.title) {
    widgets.push({
      decoratedText: {
        text: `<b>${payload.title}</b>`,
      },
    });
  }

  widgets.push({
    textParagraph: { text: payload.text },
  });

  if (payload.attachmentUrls && payload.attachmentUrls.length > 0) {
    widgets.push({
      buttonList: {
        buttons: payload.attachmentUrls.map((url) => ({
          text: url.split('/').pop() ?? 'Attachment',
          onClick: { openLink: { url } },
        })),
      },
    });
  }

  return {
    cardsV2: [
      {
        cardId: `msg-${Date.now()}`,
        card: {
          header: payload.title ? { title: payload.title } : undefined,
          sections: [{ widgets }],
        },
      },
    ],
  };
}

/**
 * Send via Google Chat API (OAuth connection).
 * Uses Card v2 format for rich rendering.
 */
async function sendViaChatApi(opts: {
  accessToken: string;
  spaceName: string; // e.g. "spaces/AAABBB"
  payload: SendPayload;
}): Promise<{ messageId: string }> {
  const card = buildCard(opts.payload);

  const res = await fetch(`https://chat.googleapis.com/v1/${opts.spaceName}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(card),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Chat API error ${res.status}: ${body}`);
  }

  const data = (await res.json()) as { name?: string };
  return { messageId: data.name ?? crypto.randomUUID() };
}

/**
 * Send via incoming webhook URL (basic/webhook connection).
 */
async function sendViaWebhook(webhookUrl: string, payload: SendPayload): Promise<{ messageId: string }> {
  const text = payload.title ? `**${payload.title}**\n\n${payload.text}` : payload.text;

  const res = await safeFetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Chat send error ${res.status}: ${body}`);
  }

  return { messageId: crypto.randomUUID() };
}

/**
 * Main send entry point. Routes to Chat API or webhook based on connection metadata.
 *
 * @param webhookUrl - Decrypted webhook URL (used in webhook mode only)
 * @param payload
 * @param opts - Extended options for OAuth connections.
 */
export async function sendGoogleChatMessage(
  webhookUrl: string,
  payload: SendPayload,
  opts?: {
    meta?: Record<string, unknown>;
    decryptFn?: (encrypted: string) => string;
    updateMetaFn?: (updates: Record<string, unknown>) => Promise<void>;
  },
): Promise<{ messageId: string }> {
  const meta = opts?.meta;

  // OAuth mode: meta.authType === 'oauth' with spaceName
  if (meta?.['authType'] === 'oauth' && meta['spaceName']) {
    const decrypt = opts?.decryptFn ?? ((s: string) => s);
    let accessToken = decrypt(meta['accessToken'] as string);
    const refreshToken = decrypt(meta['refreshToken'] as string);
    const expiresAt = (meta['expiresAt'] as number) ?? 0;

    // Refresh if expired
    const refreshed = await refreshGoogleToken({ refreshToken, expiresAt });
    if (refreshed) {
      accessToken = refreshed.accessToken;
      if (opts?.updateMetaFn) {
        await opts
          .updateMetaFn({
            ...meta,
            accessToken: accessToken,
            expiresAt: refreshed.expiresAt,
          })
          .catch(() => {
            /* non-critical */
          });
      }
    }

    return sendViaChatApi({
      accessToken,
      spaceName: meta['spaceName'] as string,
      payload,
    });
  }

  // Webhook mode (legacy)
  return sendViaWebhook(webhookUrl, payload);
}
