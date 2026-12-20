import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../lib/secrets.js';
import { getChannel, markChannelRemoved } from '../repositories/channels.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';

/** The bot may be unable to leave (Slack permission, or it was already out); the channel is removed here either way. */
async function botLeaves(token: string, externalId: string): Promise<boolean> {
  try {
    await new WebClient(token).conversations.leave({ channel: externalId });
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
  if (!connection || !channel || channel.platformConnectionId !== connection.id || channel.removedAt)
    return 'not_found';

  await markChannelRemoved(db, orgId, channelId);

  const encrypted = (connection.meta as { token?: unknown } | null)?.token;
  if (typeof encrypted !== 'string' || encrypted === '') return { removed: true, botLeft: false };
  return { removed: true, botLeft: await botLeaves(decryptSecret(encrypted), channel.externalId) };
}
