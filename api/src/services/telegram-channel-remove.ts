import { getOwnerDb } from '../database.js';
import { getChannel, listChannelsOnPlatformAcrossOrgs, markChannelRemoved } from '../repositories/channels.js';
import { findConnectionForPlatform } from '../repositories/platform-connections.js';
import { ownBotTokenOf, telegramApi } from './telegram-connector.js';
import type { Db } from '../db/index.js';

/**
 * The bot may be unable to leave (it was already kicked, or Telegram refuses); the group is removed here either way.
 * It also stays when another organisation uses the same group, because they share the bot.
 */
async function botLeaves(meta: unknown, channel: { id: string; externalId: string }): Promise<boolean> {
  try {
    const sameGroup = await listChannelsOnPlatformAcrossOrgs(getOwnerDb(), 'telegram', channel.externalId);
    if (sameGroup.some((c) => c.id !== channel.id)) return false;
    const reply = await telegramApi('leaveChat', { chat_id: channel.externalId }, ownBotTokenOf(meta));
    return reply['ok'] === true;
  } catch {
    return false;
  }
}

export async function removeTelegramChannel(
  db: Db,
  orgId: string,
  channelId: string,
): Promise<{ removed: true; botLeft: boolean } | 'not_found'> {
  const connection = await findConnectionForPlatform(db, orgId, 'telegram');
  if (!connection) return 'not_found';
  const channel = await getChannel(db, orgId, channelId);
  if (!channel || channel.platformConnectionId !== connection.id) return 'not_found';

  await markChannelRemoved(db, orgId, channelId);
  return { removed: true, botLeft: await botLeaves(connection.meta, channel) };
}
