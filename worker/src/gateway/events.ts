import { and, eq, isNull } from 'drizzle-orm';
import { announcementAcks, deliveryLog } from '../db/index.js';
import { ACK_REACTION } from '../senders/discord.js';
import { markAcknowledged } from '../services/ack-mark.js';
import { storeMessages, type Channel, type Db } from '../services/discord-ingest.js';

const ACK_EMOJI = decodeURIComponent(ACK_REACTION);
const MAX_PARENTS_KEPT = 5000;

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

/** A dispatch from the Gateway. One failure is logged and dropped; the slower poll picks the message up. */
export async function handleDispatch(ctx: BotContext, event: string, data: unknown): Promise<void> {
  try {
    if (event === 'READY') ctx.botUserId = (data as { user?: { id?: string } }).user?.id ?? ctx.botUserId;
    else if (event === 'MESSAGE_CREATE') await onMessage(ctx, data as MessageEvent);
    else if (event === 'MESSAGE_REACTION_ADD') await onReaction(ctx, data as ReactionEvent);
  } catch (err) {
    console.error(`[discord-gateway] ${event} failed:`, err instanceof Error ? err.message : 'unknown error');
  }
}
