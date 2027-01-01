export type HelpPlatform = 'discord' | 'slack' | 'telegram';

const STEPS: Record<HelpPlatform, string> = {
  discord:
    'A channel marked "Bot has no access" is private: Discord hides it from the bot until you give it access. In Discord, open the channel, choose Edit Channel, then Permissions, and add the bot (the ChannelOps bot, or your own). Switch on View Channel, Send Messages, Embed Links and Read Message History. Then close this window and choose Sync again.',
  slack:
    'Slack only shows a private or shared channel that the app is already in. In Slack, open the channel, choose Integrations, then Add apps, and add this app. Then choose channels again.',
  telegram:
    'A private group works: open the link below and pick it. For a private channel, first make the bot an admin of the channel, then add it with its chat ID.',
};

export const PRIVATE_HELP_TITLE = "Don't see a private channel?";

export default function PrivateChannelHelp({ platform }: { platform: HelpPlatform }) {
  return (
    <details style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
      <summary style={{ cursor: 'pointer', color: 'var(--color-brand)', fontWeight: 500 }}>
        {PRIVATE_HELP_TITLE}
      </summary>
      <p style={{ marginTop: 6, lineHeight: 1.6 }}>{STEPS[platform]}</p>
    </details>
  );
}
