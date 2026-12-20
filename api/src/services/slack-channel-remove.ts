import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../lib/secrets.js';
import { getOwnerDb } from '../database.js';
import { getChannel, listChannelsOnPlatformAcrossOrgs, markChannelRemoved } from '../repositories/channels.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';

/**
 * The bot may be unable to leave (Slack permission, or it was already out); the channel is removed here either way.
 * It also stays when another organisation uses the same channel through the same workspace, because they share the bot.
 */
async function botLeaves(encrypted: unknown, channel: { id: string; externalId: string }): Promise<boolean> {
  if (typeof encrypted !== 'string' || encrypted === '') return false;
  try {
    const sameChannel = await listChannelsOnPlatformAcrossOrgs(getOwnerDb(), 'slack', channel.externalId);
    if (sameChannel.some((c) => c.id !== channel.id)) return false;
    await new WebClient(decryptSecret(encrypted)).conversations.leave({ channel: channel.externalId });
    return true;
  } catch {
    return false;
  }
}

export async function removeSlackChannel(
  db: Db,
  orgId: string,
  connectionId: string,
  channelId: string,
): Promise<{ removed: true; botLeft: boolean } | 'not_found'> {
  const [connection, channel] = await Promise.all([
    getPlatformConnection(db, connectionId, orgId),
    getChannel(db, orgId, channelId),
  ]);
  if (!connection || connection.platform !== 'slack') return 'not_found';
  if (!channel || channel.platformConnectionId !== connection.id) return 'not_found';

  await markChannelRemoved(db, orgId, channelId);

  const token = (connection.meta as { token?: unknown } | null)?.token;
  return { removed: true, botLeft: await botLeaves(token, channel) };
}
