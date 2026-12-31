import { and, eq, isNull } from 'drizzle-orm';
import { announcementAcks, deliveryLog } from '../db/index.js';
import { ACK_REACTION, CONFIRM_PREFIX } from '../senders/discord.js';
import { displayNameOf, recordConfirmation, REPLY_RETRY } from '../services/discord-confirm.js';
import { markAcknowledged } from '../services/ack-mark.js';
import { storeMessages, type Channel, type Db } from '../services/discord-ingest.js';

const ACK_EMOJI = decodeURIComponent(ACK_REACTION);
const MAX_PARENTS_KEPT = 5000;
/** Discord wants an answer to a button press within 3 seconds. */
const ANSWER_WITHIN_MS = 2500;
const BUTTON_PRESS = 3;
const PRIVATE = 64;

/** What one bot's events are matched against: refreshed by the supervisor every minute. */
export type BotContext = {
  db: Db;
  botToken: string;
  /** Monitored Discord channels of this bot's connections, by Discord channel id. */
  channels: Map<string, Channel[]>;
  /** Server ids of those connections. Messages from other servers are never looked up. */
  guildIds: Set<string>;
  botUserId: string | null;
  /** Parent channel of a channel id (a forum post's forum), or null when it has none. */
  parents: Map<string, string | null>;
};

type MessageEvent = {
  id?: string;
  channel_id?: string;
  guild_id?: string;
  content?: string;
  author?: { id: string; username: string; bot?: boolean };
};

type ReactionEvent = {
  guild_id?: string;
  user_id?: string;
  message_id?: string;
  emoji?: { name?: string | null };
  member?: { user?: { bot?: boolean } };
};

type InteractionEvent = {
  id?: string;
  token?: string;
  type?: number;
  guild_id?: string;
  data?: { custom_id?: string };
  member?: {
    nick?: string | null;
    user?: { id?: string; username?: string; global_name?: string | null; bot?: boolean };
  };
};

async function parentOf(ctx: BotContext, channelId: string): Promise<string | null> {
  if (ctx.parents.has(channelId)) return ctx.parents.get(channelId) ?? null;
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}`, {
    headers: { Authorization: `Bot ${ctx.botToken}` },
  });
  // Not remembered on a failure, so the next message asks again.
  if (!res.ok) return null;
  const data = (await res.json()) as { parent_id?: unknown };
  const parent = typeof data.parent_id === 'string' ? data.parent_id : null;
  if (ctx.parents.size >= MAX_PARENTS_KEPT) ctx.parents.clear();
  ctx.parents.set(channelId, parent);
  return parent;
}

/** Every monitored channel row for the Discord channel, since two organisations can watch the same one. */
async function monitoredChannels(ctx: BotContext, ev: MessageEvent): Promise<Channel[]> {
  const direct = ctx.channels.get(ev.channel_id ?? '');
  if (direct) return direct;
  if (!ev.guild_id || !ev.channel_id || !ctx.guildIds.has(ev.guild_id)) return [];
  const parent = await parentOf(ctx, ev.channel_id);
  return parent ? (ctx.channels.get(parent) ?? []) : [];
}

async function onMessage(ctx: BotContext, ev: MessageEvent): Promise<void> {
  if (!ev.id || !ev.author || ev.author.bot || !ev.content) return;
  for (const channel of await monitoredChannels(ctx, ev)) {
    await storeMessages(ctx.db, channel, [{ id: ev.id, author: ev.author, content: ev.content }]);
  }
}

function isPersonsConfirmation(ctx: BotContext, ev: ReactionEvent): boolean {
  if (ev.emoji?.name !== ACK_EMOJI || !ev.message_id || !ev.user_id) return false;
  if (!ev.guild_id || !ctx.guildIds.has(ev.guild_id)) return false;
  return ev.user_id !== ctx.botUserId && !ev.member?.user?.bot;
}

async function onReaction(ctx: BotContext, ev: ReactionEvent): Promise<void> {
  if (!isPersonsConfirmation(ctx, ev) || !ev.message_id) return;
  const delivery = await ctx.db.query.deliveryLog.findFirst({ where: eq(deliveryLog.messageId, ev.message_id) });
  if (!delivery) return;
  const acks = await ctx.db.query.announcementAcks.findMany({
    where: and(
      eq(announcementAcks.announcementId, delivery.announcementId),
      eq(announcementAcks.channelId, delivery.channelId),
      eq(announcementAcks.status, 'pending'),
      isNull(announcementAcks.acknowledgedAt),
    ),
  });
  const now = new Date();
  for (const ack of acks) await markAcknowledged(ctx.db, ack.id, ack.announcementId, 'discord', now);
}

async function answer(ev: InteractionEvent, text: string): Promise<void> {
  const res = await fetch(`https://discord.com/api/v10/interactions/${ev.id}/${ev.token}/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(2000),
    body: JSON.stringify({ type: 4, data: { content: text, flags: PRIVATE } }),
  });
  if (!res.ok) console.error(`[discord-gateway] INTERACTION_CREATE answer refused (${res.status})`);
}

function confirmToken(ev: InteractionEvent): string | null {
  const customId = ev.data?.custom_id ?? '';
  if (ev.type !== BUTTON_PRESS || !ev.id || !ev.token || !customId.startsWith(CONFIRM_PREFIX)) return null;
  return customId.slice(CONFIRM_PREFIX.length);
}

/** The person who pressed, when they are not a bot. */
function presser(ev: InteractionEvent): { userId: string; name: string } | null {
  const user = ev.member?.user;
  if (!user?.id || user.bot) return null;
  return { userId: user.id, name: displayNameOf(ev.member) };
}

async function withinTime(work: Promise<string>): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  const tooSlow = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve(REPLY_RETRY), ANSWER_WITHIN_MS);
  });
  try {
    return await Promise.race([work.catch(() => REPLY_RETRY), tooSlow]);
  } finally {
    clearTimeout(timer);
  }
}

async function onInteraction(ctx: BotContext, ev: InteractionEvent): Promise<void> {
  const token = confirmToken(ev);
  const person = token ? presser(ev) : null;
  if (!token || !person) return;
  // A server added in the last minute is not loaded yet: ask the person to press again rather than leave them with a failure.
  if (!ev.guild_id || !ctx.guildIds.has(ev.guild_id)) return answer(ev, REPLY_RETRY);
  await answer(ev, await withinTime(recordConfirmation(ctx.db, { token, ...person })));
}

/** A dispatch from the Gateway. One failure is logged and dropped; the slower poll picks the message up. */
export async function handleDispatch(ctx: BotContext, event: string, data: unknown): Promise<void> {
  try {
    if (event === 'READY') ctx.botUserId = (data as { user?: { id?: string } }).user?.id ?? ctx.botUserId;
    else if (event === 'MESSAGE_CREATE') await onMessage(ctx, data as MessageEvent);
    else if (event === 'MESSAGE_REACTION_ADD') await onReaction(ctx, data as ReactionEvent);
    else if (event === 'INTERACTION_CREATE') await onInteraction(ctx, data as InteractionEvent);
  } catch (err) {
    console.error(`[discord-gateway] ${event} failed:`, err instanceof Error ? err.message : 'unknown error');
  }
}
