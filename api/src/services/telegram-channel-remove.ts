import { getOwnerDb } from '../database.js';
import { getChannel, listChannelsOnPlatformAcrossOrgs, markChannelRemoved } from '../repositories/channels.js';
import { findConnectionForPlatform } from '../repositories/platform-connections.js';
import { ownBotTokenOf, telegramApi } from './telegram-connector.js';
import type { Db } from '../db/index.js';

const LEAVE_TIMEOUT_MS = 8000;

/**
 * The bot may be unable to leave (it was already kicked, or Telegram refuses); the group is removed here either way.
 * It also stays when another organisation uses the same group, because they share the bot.
 */
async function botLeaves(meta: unknown, channel: { id: string; externalId: string }): Promise<boolean> {
  try {
    const call = telegramApi('leaveChat', { chat_id: channel.externalId }, ownBotTokenOf(meta));
    const wait = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), LEAVE_TIMEOUT_MS));
    const reply = await Promise.race([call, wait]);
    return reply['ok'] === true;
  } catch {
    return false;
  }
}

async function usedByAnotherOrganisation(channel: { id: string; externalId: string }): Promise<boolean> {
  const sameGroup = await listChannelsOnPlatformAcrossOrgs(getOwnerDb(), 'telegram', channel.externalId);
  return sameGroup.some((c) => c.id !== channel.id);
}

export async function removeTelegramChannel(
  db: Db,
  orgId: string,
  channelId: string,
): Promise<{ removed: true; botLeft: boolean; groupShared: boolean } | 'not_found'> {
  const connection = await findConnectionForPlatform(db, orgId, 'telegram');
  if (!connection) return 'not_found';
  const channel = await getChannel(db, orgId, channelId);
  if (!channel || channel.platformConnectionId !== connection.id) return 'not_found';

  await markChannelRemoved(db, orgId, channelId);
  if (await usedByAnotherOrganisation(channel)) return { removed: true, botLeft: false, groupShared: true };
  return { removed: true, botLeft: await botLeaves(connection.meta, channel), groupShared: false };
}
