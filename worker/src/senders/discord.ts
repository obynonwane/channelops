import { safeFetch } from '../lib/safe-fetch.js';
import { decryptSecret } from '../db/index.js';
import { gatewayEnabled } from '../lib/discord-gateway-live.js';

// ChannelOps brand colour as Discord embed colour (burnt orange #C84000 → decimal)
const EMBED_COLOR = 0xc84000;
// Ack reaction emoji — white check mark (✅)
export const ACK_REACTION = '%E2%9C%85';

type Message = { embeds: Array<Record<string, unknown>>; components?: unknown[] };

async function buildAttachmentForm(message: Message, attachments: string[]): Promise<FormData> {
  const form = new FormData();
  form.append('payload_json', JSON.stringify(message));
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
  return form;
}

const FORUM = 15;
const MEDIA = 16;
const POST_TITLE_MAX = 100;
const NO_POST_PERMISSION =
  'Forum posts need the ChannelOps bot to have permission to create posts. Connect this server again to grant it.';
const TAG_REQUIRED = 'This forum needs a tag on every post, and ChannelOps cannot choose one yet.';

type Payload = {
  title: string;
  text: string;
  attachmentUrls?: string[];
  requestAck?: boolean;
  /** The recipient's confirmation token; the Confirm button carries it. */
  confirmToken?: string | null;
  isWebhookMode?: boolean;
};

/** Discord's channel type (forum 15, media 16), or null when it cannot be read; the send then goes as a message. */
async function channelType(botToken: string, channelId: string): Promise<number | null> {
  try {
    const res = await fetch(`https://discord.com/api/v10/channels/${channelId}`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (res.status === 429 || res.status >= 500)
      throw new Error(`Discord could not tell the channel type (${res.status})`);
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return typeof data['type'] === 'number' ? data['type'] : null;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Discord could not')) throw err;
    return null;
  }
}

export function forumPostTitle(title: string, text: string): string {
  const source = title.trim() || (text.split('\n').find((line) => line.trim()) ?? '').trim() || 'Announcement';
  return Array.from(source).slice(0, POST_TITLE_MAX).join('');
}

export const CONFIRM_PREFIX = 'confirm:';

/** The Confirm button, only where a person's press can reach us: a bot message while the live connection is on. */
function confirmButtons(payload: Payload): unknown[] | undefined {
  if (!payload.requestAck || !payload.confirmToken || payload.isWebhookMode || !gatewayEnabled()) return undefined;
  const button = { type: 2, style: 3, label: 'Confirm', custom_id: `${CONFIRM_PREFIX}${payload.confirmToken}` };
  return [{ type: 1, components: [button] }];
}

async function postToBotEndpoint(
  botToken: string,
  url: string,
  body: Record<string, unknown>,
  message: Message,
  attachments: string[],
): Promise<Response> {
  if (attachments.length === 0) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bot ${botToken}` },
      body: JSON.stringify(body),
    });
  }
  const form = await buildAttachmentForm(message, attachments);
  const wrapped = 'message' in body ? { ...body, message } : body;
  form.set('payload_json', JSON.stringify(wrapped));
  return fetch(url, { method: 'POST', headers: { Authorization: `Bot ${botToken}` }, body: form });
}

function refusal(status: number, text: string, isForum: boolean): Error {
  if (isForum && status === 403) return new Error(NO_POST_PERMISSION);
  if (isForum && status === 400 && text.includes('40067')) return new Error(TAG_REQUIRED);
  return new Error(`Discord send error ${status}: ${text}`);
}

/** A forum or media post is its own channel, and its id is also the id of its first message. Best effort. */
async function addAckReaction(botToken: string, channelId: string, messageId: string): Promise<void> {
  await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${messageId}/reactions/${ACK_REACTION}/@me`, {
    method: 'PUT',
    headers: { Authorization: `Bot ${botToken}` },
  }).catch(() => {});
}

function messageFor(payload: Payload, embed: Record<string, unknown>): Message {
  const components = confirmButtons(payload);
  return { embeds: [embed], ...(components && { components }) };
}

async function sendAsBot(
  botToken: string,
  channelId: string,
  payload: Payload,
  embed: Record<string, unknown>,
): Promise<string> {
  const type = await channelType(botToken, channelId);
  const isForum = type === FORUM || type === MEDIA;
  const attachments = payload.attachmentUrls ?? [];
  const url = `https://discord.com/api/v10/channels/${channelId}/${isForum ? 'threads' : 'messages'}`;
  const message = messageFor(payload, embed);
  const body = isForum ? { name: forumPostTitle(payload.title, payload.text), message } : message;
  const res = await postToBotEndpoint(botToken, url, body, message, attachments);
  if (!res.ok) throw refusal(res.status, await res.text(), isForum);
  const id = String(((await res.json()) as Record<string, unknown>)['id'] ?? '');
  if (payload.requestAck && id) await addAckReaction(botToken, isForum ? id : channelId, id);
  return id;
}

async function sendViaWebhook(
  webhookUrl: string,
  embed: Record<string, unknown>,
  attachments: string[],
): Promise<string> {
  let res: Response;
  if (attachments.length > 0) {
    const form = await buildAttachmentForm({ embeds: [embed] }, attachments);
    res = await safeFetch(webhookUrl, { method: 'POST', body: form, maxBytes: 1_000_000 });
  } else {
    res = await safeFetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed], wait: true }),
    });
  }
  if (!res.ok) throw new Error(`Discord send error ${res.status}: ${await res.text()}`);
  return String(((await res.json()) as Record<string, unknown>)['id'] ?? '');
}

export async function sendDiscordMessage(
  encryptedTokenOrWebhookUrl: string,
  channelExternalId: string,
  payload: Payload,
): Promise<{ messageId: string }> {
  const secret = decryptSecret(encryptedTokenOrWebhookUrl);
  // Build Discord embed object (PRD §11.1: Discord destination = Embed)
  const embed: Record<string, unknown> = { color: EMBED_COLOR, description: payload.text };
  if (payload.title) embed['title'] = payload.title;

  if (payload.isWebhookMode) {
    return { messageId: await sendViaWebhook(secret, embed, payload.attachmentUrls ?? []) };
  }
  return { messageId: await sendAsBot(secret, channelExternalId, payload, embed) };
}

/**
 * Edit a sent announcement: its embed keeps the title and colour it went out with and gets the new text. When the bot may
 * not read the message, the embed is sent without its title; a message with no embed gets the text as its content. A forum or media
 * post is its own channel with the same id as its first message. The message's button is left as it is.
 */
function editBody(input: {
  rich: Array<Record<string, unknown>>;
  unreadable: boolean;
  text: string;
  title?: string | undefined;
}) {
  const { rich, unreadable, text, title } = input;
  if (rich.length > 0 || unreadable) {
    return {
      embeds: [{ color: EMBED_COLOR, ...rich[0], ...(title && { title }), description: text }, ...rich.slice(1)],
    };
  }
  return { content: title ? `**${title}**\n\n${text}` : text };
}

export async function editDiscordMessage(
  botToken: string,
  channelId: string,
  messageId: string,
  text: string,
  title?: string,
): Promise<void> {
  const headers = { Authorization: `Bot ${botToken}` };
  const url = (channel: string) => `https://discord.com/api/v10/channels/${channel}/messages/${messageId}`;
  let channel = channelId;
  let current = await fetch(url(channel), { headers });
  if (current.status === 404) {
    channel = messageId;
    current = await fetch(url(channel), { headers });
  }
  if (!current.ok && current.status !== 403) throw new Error(`Discord edit error ${current.status}`);
  const found = current.ok
    ? (((await current.json()) as { embeds?: Array<Record<string, unknown>> }).embeds ?? [])
    : [];
  const rich = found.filter((embed) => embed['type'] === undefined || embed['type'] === 'rich');
  const unreadable = !current.ok;
  const body = editBody({ rich, unreadable, text, title });
  const res = await fetch(url(channel), {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Discord edit error ${res.status}`);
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
  const reactions = (channelId: string) =>
    fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${messageId}/reactions/${ACK_REACTION}`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
  let res = await reactions(channelExternalId);
  // A forum or media post is its own channel with the same id as its first message.
  if (res.status === 404) res = await reactions(messageId);

  if (!res.ok) return { hasAck: false, reactorIds: [] };

  const users = (await res.json()) as Array<{ id: string; bot?: boolean }>;
  if (!Array.isArray(users)) return { hasAck: false, reactorIds: [] };

  // Exclude the bot's own reaction (we placed it as instruction)
  const nonBotReactors = users.filter((u) => !u.bot);
  return { hasAck: nonBotReactors.length > 0, reactorIds: nonBotReactors.map((u) => u.id) };
}
