import { safeFetch } from '../lib/safe-fetch.js';
import { decryptSecret } from '../db/index.js';

// ChannelOps brand colour as Discord embed colour (burnt orange #C84000 → decimal)
const EMBED_COLOR = 0xc84000;
// Ack reaction emoji — white check mark (✅)
const ACK_REACTION = '%E2%9C%85';

export async function sendDiscordMessage(
  encryptedTokenOrWebhookUrl: string,
  channelExternalId: string,
  payload: {
    title: string;
    text: string;
    attachmentUrls?: string[];
    requestAck?: boolean;
    isWebhookMode?: boolean;
  },
): Promise<{ messageId: string }> {
  const secret = decryptSecret(encryptedTokenOrWebhookUrl);
  const attachments = payload.attachmentUrls ?? [];

  // Build Discord embed object (PRD §11.1: Discord destination = Embed)
  const embed: Record<string, unknown> = {
    color: EMBED_COLOR,
    description: payload.text,
  };
  if (payload.title) embed['title'] = payload.title;

  let res: Response;

  if (payload.isWebhookMode) {
    // Webhook mode: POST to the webhook URL directly (send-only, no bot token)
    if (attachments.length > 0) {
      const form = new FormData();
      form.append('payload_json', JSON.stringify({ embeds: [embed] }));
      let idx = 0;
      for (const url of attachments) {
        try {
          const fileRes = await safeFetch(url, { maxBytes: 25_000_000 });
          if (!fileRes.ok) continue;
          const blob = await fileRes.blob();
          const filename = url.split('/').pop() ?? `attachment_${idx}`;
          form.append(`files[${idx}]`, blob, filename);
          idx++;
        } catch {
          // Skip failed downloads
        }
      }
      res = await safeFetch(secret, { method: 'POST', body: form, maxBytes: 1_000_000 });
    } else {
      res = await safeFetch(secret, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embeds: [embed], wait: true }),
      });
    }
  } else {
    // Full bot mode: POST to channel via bot token
    const botToken = secret;
    if (attachments.length > 0) {
      const form = new FormData();
      form.append('payload_json', JSON.stringify({ embeds: [embed] }));
      let idx = 0;
      for (const url of attachments) {
        try {
          const fileRes = await safeFetch(url, { maxBytes: 25_000_000 });
          if (!fileRes.ok) continue;
          const blob = await fileRes.blob();
          const filename = url.split('/').pop() ?? `attachment_${idx}`;
          form.append(`files[${idx}]`, blob, filename);
          idx++;
        } catch {
          // Skip failed downloads
        }
      }
      res = await fetch(`https://discord.com/api/v10/channels/${channelExternalId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bot ${botToken}` },
        body: form,
      });
    } else {
      res = await fetch(`https://discord.com/api/v10/channels/${channelExternalId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bot ${botToken}` },
        body: JSON.stringify({ embeds: [embed] }),
      });
    }
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Discord send error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const messageId = String(data['id'] ?? '');

  // Post ✅ reaction on the message so partners can ack by clicking it (bot mode only)
  if (payload.requestAck && !payload.isWebhookMode && messageId && channelExternalId) {
    const botToken = secret;
    await fetch(
      `https://discord.com/api/v10/channels/${channelExternalId}/messages/${messageId}/reactions/${ACK_REACTION}/@me`,
      { method: 'PUT', headers: { Authorization: `Bot ${botToken}` } },
    ).catch(() => {
      // Non-fatal — ack reaction is best-effort
    });
  }

  return { messageId };
}

/**
 * Poll Discord message reactions to check if anyone has added ✅.
 * Called by the ack-poll processor every 2.5 min.
 */
export async function pollDiscordReactions(
  botToken: string,
  channelExternalId: string,
  messageId: string,
): Promise<{ hasAck: boolean; reactorIds: string[] }> {
  const res = await fetch(
    `https://discord.com/api/v10/channels/${channelExternalId}/messages/${messageId}/reactions/${ACK_REACTION}`,
    { headers: { Authorization: `Bot ${botToken}` } },
  );

  if (!res.ok) return { hasAck: false, reactorIds: [] };

  const users = (await res.json()) as Array<{ id: string; bot?: boolean }>;
  if (!Array.isArray(users)) return { hasAck: false, reactorIds: [] };

  // Exclude the bot's own reaction (we placed it as instruction)
  const nonBotReactors = users.filter((u) => !u.bot);
  return { hasAck: nonBotReactors.length > 0, reactorIds: nonBotReactors.map((u) => u.id) };
}
