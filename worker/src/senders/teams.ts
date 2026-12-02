import { safeFetch } from '../lib/safe-fetch.js';
import { refreshTeamsToken } from '../lib/refresh-oauth-token.js';

type SendPayload = { title: string; text: string; attachmentUrls?: string[] };
type Branding = { displayName?: string | null; logoUrl?: string | null };

/**
 * Build an Adaptive Card body for Teams Graph API messages.
 */
function buildAdaptiveCard(payload: SendPayload): object {
  const bodyItems: object[] = [];

  if (payload.title) {
    bodyItems.push({
      type: 'TextBlock',
      text: payload.title,
      weight: 'Bolder',
      size: 'Medium',
      wrap: true,
    });
  }

  bodyItems.push({
    type: 'TextBlock',
    text: payload.text,
    wrap: true,
  });

  if (payload.attachmentUrls && payload.attachmentUrls.length > 0) {
    bodyItems.push({
      type: 'TextBlock',
      text: 'Attachments:',
      weight: 'Bolder',
      wrap: true,
    });
    for (const url of payload.attachmentUrls) {
      const name = url.split('/').pop() ?? url;
      bodyItems.push({
        type: 'ActionSet',
        actions: [{ type: 'Action.OpenUrl', title: name, url }],
      });
    }
  }

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          type: 'AdaptiveCard',
          version: '1.4',
          body: bodyItems,
        },
      },
    ],
  };
}

/**
 * Send via Microsoft Graph API (OAuth connection).
 * Uses Adaptive Card format for rich rendering.
 */
async function sendViaGraphApi(opts: {
  accessToken: string;
  teamId: string;
  channelId: string;
  payload: SendPayload;
}): Promise<{ messageId: string }> {
  const card = buildAdaptiveCard(opts.payload);

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/teams/${encodeURIComponent(opts.teamId)}/channels/${encodeURIComponent(opts.channelId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(card),
    },
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Teams Graph API error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as { id: string };
  return { messageId: data.id };
}

/**
 * Send via incoming webhook URL (basic/webhook connection).
 * Uses MessageCard format.
 */
async function sendViaWebhook(
  webhookUrl: string,
  payload: SendPayload,
  branding?: Branding,
): Promise<{ messageId: string }> {
  const card = {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    summary: payload.title || payload.text.slice(0, 100),
    themeColor: '0078D4',
    title: payload.title || undefined,
    sections: [
      {
        ...(branding?.displayName && {
          activityTitle: branding.displayName,
          ...(branding.logoUrl && { activityImage: branding.logoUrl }),
        }),
        text: payload.text,
      },
    ],
  };

  const res = await safeFetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(card),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Teams send error ${res.status}: ${text}`);
  }

  return { messageId: `teams-${Date.now()}` };
}

/**
 * Main send entry point. Routes to Graph API or webhook based on connection metadata.
 *
 * @param connectionOrWebhookUrl - Either a decrypted webhook URL (legacy/webhook mode)
 *                                  OR use opts.meta to detect OAuth mode.
 * @param payload
 * @param branding
 * @param opts - Extended options for OAuth connections.
 */
export async function sendTeamsMessage(
  connectionOrWebhookUrl: string,
  payload: SendPayload,
  branding?: Branding,
  opts?: {
    meta?: Record<string, unknown>;
    decryptFn?: (encrypted: string) => string;
    updateMetaFn?: (updates: Record<string, unknown>) => Promise<void>;
  },
): Promise<{ messageId: string }> {
  const meta = opts?.meta;

  // OAuth mode: meta.authType === 'oauth' with teamId + channelId
  if (meta?.['authType'] === 'oauth' && meta['teamId'] && meta['channelId']) {
    const decrypt = opts?.decryptFn ?? ((s: string) => s);
    let accessToken = decrypt(meta['accessToken'] as string);
    const refreshToken = decrypt(meta['refreshToken'] as string);
    const expiresAt = (meta['expiresAt'] as number) ?? 0;

    // Refresh if expired
    const refreshed = await refreshTeamsToken({ refreshToken, expiresAt });
    if (refreshed) {
      accessToken = refreshed.accessToken;
      // Persist the new token if an updater is provided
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

    return sendViaGraphApi({
      accessToken,
      teamId: meta['teamId'] as string,
      channelId: meta['channelId'] as string,
      payload,
    });
  }

  // Webhook mode (legacy + basic connections)
  return sendViaWebhook(connectionOrWebhookUrl, payload, branding);
}
