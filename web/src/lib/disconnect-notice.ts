export type ViberDisconnect = { ok: boolean; webhookRemoved?: boolean | null; keptForOthers?: boolean };

const SELF_HOSTED_NAMES = { mattermost: 'Mattermost', rocketchat: 'Rocket.Chat' } as const;

export function viberDisconnectNotice(result: ViberDisconnect): string {
  if (result.keptForOthers) {
    return 'Disconnected. Viber keeps sending to ChannelOps for now, because another connection uses the same bot.';
  }
  if (result.webhookRemoved === false) {
    return 'Disconnected. Viber did not confirm that it stopped sending messages to ChannelOps. Remove the webhook for this bot in Viber as well.';
  }
  return 'Disconnected.';
}

export function selfHostedDisconnectNotice(platform: keyof typeof SELF_HOSTED_NAMES): string {
  return `Disconnected. If you set up an outgoing webhook in ${SELF_HOSTED_NAMES[platform]}, delete it so it stops calling ChannelOps.`;
}

export const DISCORD_DISCONNECTED =
  'Disconnected. The bot stays in your Discord server until you remove it there: open Server Settings, then Integrations, and remove it.';

export const DISCONNECT_FAILED = 'Could not disconnect. Try again.';
