import type { Db } from '../db/index.js';
import {
  findMonitoredChannelsAcrossOrgs,
  listChannelsOnPlatformAcrossOrgs,
  markChannelDisconnected,
} from '../repositories/channels.js';
import { soleOwner } from '../lib/sole-owner.js';
import {
  handleStartCommand,
  inviteCodeFrom,
  readTelegramMessage,
  type CustomBot,
  type TelegramMessage,
} from './telegram-connector.js';

function asText(value: unknown): string {
  return value == null ? '' : String(value);
}

async function ingestForBot(db: Db, bot: CustomBot, m: TelegramMessage): Promise<void> {
  const known = (await findMonitoredChannelsAcrossOrgs(db, 'telegram', m.chatId)).filter(
    (c) => c.platformConnectionId === bot.connectionId,
  );
  const chan = soleOwner(known);
  if (!chan) return;
  const { ingestMessage } = await import('./monitoring.js');
  await ingestMessage(db, {
    orgId: chan.orgId,
    platform: 'telegram',
    externalChannelId: m.chatId,
    externalMsgId: m.msgId,
    senderId: m.senderId,
    senderName: m.senderName,
    body: m.text,
  });
}

/** A "/connect <code>" posted in a channel the bot administers: a channel has no /start, so the code travels as a post. */
export async function handleChannelPost(db: Db, post: Record<string, unknown>, bot?: CustomBot): Promise<void> {
  const m = readTelegramMessage(post);
  if (m.chatType !== 'channel') return;
  const code = inviteCodeFrom(m.text, m.chatType);
  if (code) await handleStartCommand(db, code, m.chatId, m.chatTitle, bot);
}

async function handleCustomBotMessage(db: Db, bot: CustomBot, message: Record<string, unknown>): Promise<void> {
  const m = readTelegramMessage(message);
  const code = inviteCodeFrom(m.text, m.chatType);
  if (code) {
    await handleStartCommand(db, code, m.chatId, m.chatTitle, bot);
  } else if (m.chatId && m.text.trim()) {
    await ingestForBot(db, bot, m);
  }
}

async function handleCustomBotMembership(db: Db, bot: CustomBot, member: Record<string, unknown>): Promise<void> {
  const newMember = (member['new_chat_member'] ?? {}) as Record<string, unknown>;
  const status = asText(newMember['status']);
  const chatId = asText(((member['chat'] ?? {}) as Record<string, unknown>)['id']);
  if (status !== 'kicked' && status !== 'left') return;
  if (!chatId) return;
  const chans = await listChannelsOnPlatformAcrossOrgs(db, 'telegram', chatId);
  for (const chan of chans) {
    if (chan.platformConnectionId === bot.connectionId) await markChannelDisconnected(db, chan.id);
  }
}

/**
 * An update sent to a bot of the organisation's own. It only ever acts for that bot's organisation: a group is linked by
 * an invite code of that organisation, messages are read only for that bot's channels, and being removed from a group
 * marks that bot's channel disconnected.
 */
export async function handleCustomBotUpdate(db: Db, bot: CustomBot, update: Record<string, unknown>): Promise<void> {
  const message = update['message'] as Record<string, unknown> | undefined;
  if (message) await handleCustomBotMessage(db, bot, message);
  const channelPost = update['channel_post'] as Record<string, unknown> | undefined;
  if (channelPost) await handleChannelPost(db, channelPost, bot);
  const member = update['my_chat_member'] as Record<string, unknown> | undefined;
  if (member) await handleCustomBotMembership(db, bot, member);
}
