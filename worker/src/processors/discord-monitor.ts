/**
 * Discord monitoring via REST polling.
 *
 * Discord does not support HTTP webhooks for regular channel messages — those
 * require a persistent Gateway WebSocket connection. As a pragmatic alternative
 * this job polls each monitored Discord channel every 30 seconds using Discord's
 * REST API (GET /channels/{id}/messages?after={lastId}), classifying and storing
 * any new messages in monitored_messages.
 *
 * Latency: up to 30 s. Requires the bot token to have MESSAGE_CONTENT intent
 * enabled in the Discord Developer Portal.
 */

import { eq, and, desc } from 'drizzle-orm';
import { createDb, channels, platformConnections, monitoredMessages, decryptSecret } from '../db/index.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import { withAiCredits } from '../lib/ai-credits.js';

type Classification = 'question' | 'incident' | 'status' | 'ack' | 'noise';
type Priority = 'urgent' | 'normal' | 'low';

const CLASSIFY_PROMPT = `You are classifying partner messages for an ops team inbox.
Classify into exactly one category: question, incident, status, ack, noise.
Set priority: urgent, normal, or low.
Respond with valid JSON only: {"classification":"<cat>","confidence":<0-100>,"priority":"<p>"}`;

interface DiscordMessage {
  id: string;
  author: { id: string; username: string; bot?: boolean };
  content: string;
}

type Db = ReturnType<typeof createDb>;
type Classified = { classification: Classification; confidence: number; priority: Priority; unpaid?: boolean };

/** Paid from the team's shared AI credits. When those cannot pay, the message is kept unsorted (`unpaid`) so a person still sees it. */
async function classifyMessage(db: Db, orgId: string, body: string): Promise<Classified> {
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey || !body.trim()) {
    return { classification: 'noise', confidence: 50, priority: 'normal' };
  }
  // A failure before the model was called (credits short, or the credit tables unreadable) keeps the message
  // unsorted; only the model's own failure falls back to the default sort.
  let called = false;
  try {
    return await withAiCredits(db, orgId, 'monitor', () => {
      called = true;
      return callModel(apiKey, body);
    });
  } catch {
    const base: Classified = { classification: 'noise', confidence: 50, priority: 'normal' };
    return called ? base : { ...base, confidence: 0, unpaid: true };
  }
}

async function callModel(apiKey: string, body: string): Promise<Classified> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: aiModel('monitor'),
      max_tokens: aiMaxTokens('monitor'),
      system: CLASSIFY_PROMPT,
      messages: [{ role: 'user', content: body.slice(0, 1000) }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic returned ${res.status}`);
  const data = (await res.json()) as { content?: Array<{ type: string; text: string }> };
  const text = data.content?.[0]?.type === 'text' ? (data.content[0]?.text ?? '') : '';
  const parsed = JSON.parse(text) as {
    classification?: string;
    confidence?: number;
    priority?: string;
  };
  return {
    classification: (parsed.classification as Classification) ?? 'noise',
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 50,
    priority: (parsed.priority as Priority) ?? 'normal',
  };
}

type Channel = typeof channels.$inferSelect;

const FORUM = 15;
const MEDIA = 16;
const DISCORD_EPOCH_MS = 1_420_070_400_000n;
const RECENT_POST_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_POSTS_PER_POLL = 25;
const MAX_RETRY_WAIT_MS = 10_000;

/** The kind of each channel never changes, so it is read once per process. */
const kindCache = new Map<string, number | null>();

async function discordGet(url: string, botToken: string, retried = false): Promise<Response> {
  const res = await fetch(url, { headers: { Authorization: `Bot ${botToken}` } });
  if (res.status !== 429 || retried) return res;
  const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
  const waitMs = Math.min((body.retry_after ?? 1) * 1000, MAX_RETRY_WAIT_MS);
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  return discordGet(url, botToken, true);
}

async function channelKind(botToken: string, channelId: string): Promise<number | null> {
  if (kindCache.has(channelId)) return kindCache.get(channelId) ?? null;
  const res = await discordGet(`https://discord.com/api/v10/channels/${channelId}`, botToken);
  if (!res.ok) return null;
  const data = (await res.json()) as { type?: unknown };
  const kind = typeof data.type === 'number' ? data.type : null;
  kindCache.set(channelId, kind);
  return kind;
}

function sentAt(snowflake: string): number {
  return Number((BigInt(snowflake) >> 22n) + DISCORD_EPOCH_MS);
}

/** Active posts of a forum or media channel that had a message in the last 7 days, newest first, capped. */
function recentPostIds(threads: unknown, forumId: string, now: number): string[] {
  if (!Array.isArray(threads)) return [];
  const posts: Array<{ id: string; last: string }> = [];
  for (const t of threads as Array<Record<string, unknown>>) {
    const last = typeof t['last_message_id'] === 'string' ? t['last_message_id'] : null;
    if (t['parent_id'] !== forumId || !last || typeof t['id'] !== 'string') continue;
    if (now - sentAt(last) <= RECENT_POST_MS) posts.push({ id: t['id'], last });
  }
  posts.sort((x, y) => (BigInt(y.last) > BigInt(x.last) ? 1 : -1));
  return posts.slice(0, MAX_POSTS_PER_POLL).map((p) => p.id);
}

async function storeMessages(db: Db, channel: Channel, messages: DiscordMessage[]): Promise<void> {
  for (const msg of messages) {
    if (msg.author.bot || !msg.content) continue;

    const existing = await db.query.monitoredMessages.findFirst({
      where: and(eq(monitoredMessages.channelId, channel.id), eq(monitoredMessages.externalMsgId, msg.id)),
    });
    if (existing) continue;

    const { classification, confidence, priority, unpaid } = await classifyMessage(db, channel.orgId, msg.content);

    // Drop noise on strict-threshold channels
    if (!unpaid && classification === 'noise' && channel.noiseThreshold === 'strict') continue;

    await db.insert(monitoredMessages).values({
      orgId: channel.orgId,
      channelId: channel.id,
      externalMsgId: msg.id,
      senderId: msg.author.id,
      senderName: msg.author.username,
      body: msg.content,
      classification,
      confidence,
      priority,
      status: classification === 'noise' && !unpaid ? 'ignored' : 'pending',
    });
  }
}

async function readMessages(url: URL, botToken: string, label: string): Promise<DiscordMessage[]> {
  const res = await discordGet(url.toString(), botToken);
  if (!res.ok) {
    console.warn(`[discord-monitor] ${label} fetch failed: ${res.status}`);
    return [];
  }
  const messages = (await res.json()) as DiscordMessage[];
  return Array.isArray(messages) ? messages : [];
}

/** A text, announcement, voice or stage channel: new messages since the last one stored. */
async function pollPlainChannel(db: Db, channel: Channel, botToken: string): Promise<void> {
  const lastStored = await db.query.monitoredMessages.findFirst({
    where: and(eq(monitoredMessages.channelId, channel.id), eq(monitoredMessages.orgId, channel.orgId)),
    orderBy: [desc(monitoredMessages.receivedAt)],
  });
  const url = new URL(`https://discord.com/api/v10/channels/${channel.externalId}/messages`);
  url.searchParams.set('limit', '20');
  if (lastStored?.externalMsgId) url.searchParams.set('after', lastStored.externalMsgId);
  // Discord returns messages oldest-first when using `after` (ascending snowflake order)
  await storeMessages(db, channel, await readMessages(url, botToken, `channel ${channel.id}`));
}

/** A forum or media channel: replies in each recently active post, stored against the forum channel. */
async function pollForum(db: Db, channel: Channel, botToken: string, guildId: string, now: number): Promise<void> {
  const res = await discordGet(`https://discord.com/api/v10/guilds/${guildId}/threads/active`, botToken);
  if (!res.ok) {
    console.warn(`[discord-monitor] channel ${channel.id} active posts fetch failed: ${res.status}`);
    return;
  }
  const { threads } = (await res.json()) as { threads?: unknown };
  for (const postId of recentPostIds(threads, channel.externalId, now)) {
    const url = new URL(`https://discord.com/api/v10/channels/${postId}/messages`);
    url.searchParams.set('limit', '20');
    // Without `after`, Discord answers newest-first; store oldest-first, and skip what is already stored.
    const messages = (await readMessages(url, botToken, `post ${postId}`)).reverse();
    await storeMessages(db, channel, messages);
  }
}

async function pollOne(db: Db, channel: Channel, now: number): Promise<void> {
  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, channel.platformConnectionId),
  });
  const meta = conn?.meta as Record<string, string> | null | undefined;
  if (!meta?.['token']) return;
  const botToken = decryptSecret(meta['token']);

  const kind = await channelKind(botToken, channel.externalId);
  if ((kind === FORUM || kind === MEDIA) && meta['guildId']) {
    await pollForum(db, channel, botToken, meta['guildId'], now);
  } else {
    await pollPlainChannel(db, channel, botToken);
  }
}

export async function pollDiscordChannels(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const discordChannels = await db.query.channels.findMany({
    where: and(eq(channels.platform, 'discord'), eq(channels.monitor, true)),
  });

  const now = Date.now();
  for (const channel of discordChannels) {
    try {
      await pollOne(db, channel, now);
    } catch (err) {
      console.error(`[discord-monitor] error on channel ${channel.id}:`, err);
    }
  }
}
