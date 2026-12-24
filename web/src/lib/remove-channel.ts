import { connectors } from './api';

export async function removeChannelOf(channel: { id: string; platform: string; platformConnectionId?: string }) {
  if (channel.platform === 'slack' && channel.platformConnectionId) {
    const { botLeft } = await connectors.slack.removeChannel(channel.platformConnectionId, channel.id);
    return botLeft
      ? 'Removed. ChannelOps left the channel.'
      : 'Removed here. Slack would not let ChannelOps leave, so remove the app from that channel in Slack.';
  }
  if (channel.platform !== 'telegram') throw new Error('This channel cannot be removed here.');
  const { botLeft, groupShared } = await connectors.telegram.removeChannel(channel.id);
  if (botLeft) return 'Removed. ChannelOps left the group.';
  return groupShared
    ? 'Removed here. Another organisation still uses this group, so the bot stays in it.'
    : 'Removed here. Telegram would not let ChannelOps leave, so remove the bot from the group in Telegram.';
}

export const canRemoveChannel = (channel: { platform: string; platformConnectionId?: string | undefined }) =>
  channel.platform === 'telegram' || (channel.platform === 'slack' && Boolean(channel.platformConnectionId));
