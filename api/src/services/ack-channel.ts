type AckOwner = { partnerId: string | null; channelId: string | null };
type ChannelRef = { id: string; partnerId: string | null };

/**
 * Whether a confirmation belongs to the channel a tap came from. A partner's confirmation belongs to any channel of that
 * partner; a confirmation for a channel with no partner belongs to that channel only.
 */
export function channelOwnsAck(ack: AckOwner, channel: ChannelRef): boolean {
  if (ack.partnerId) return channel.partnerId === ack.partnerId;
  return ack.channelId !== null && channel.id === ack.channelId;
}
