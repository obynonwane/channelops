export type HelpPlatform = 'discord' | 'slack' | 'telegram';

type Guide = { heading?: string; steps: string[] };

const GUIDES: Record<HelpPlatform, Guide[]> = {
  discord: [
    {
      steps: [
        'In Discord, open the private channel and click the gear icon (Edit Channel).',
        'Choose Permissions, then Add members or roles.',
        'Pick the bot: the ChannelOps bot, or your own.',
        'Switch on View Channel, Send Messages, Embed Links and Read Message History, then save.',
        'Come back here, close this window and choose Sync channels again.',
      ],
    },
  ],
  slack: [
    {
      steps: [
        'In Slack, open the private channel.',
        'Click the channel name at the top, then open the Integrations tab.',
        'Choose Add apps and pick this app.',
        'Come back here and choose channels again.',
      ],
    },
  ],
  telegram: [
    {
      heading: 'Private group',
      steps: ['Open the link below.', 'Pick your group and confirm. Private groups work the same as public ones.'],
    },
    {
      heading: 'Private channel',
      steps: [
        'In Telegram, open the channel, then Administrators, then Add Admin, and pick the bot.',
        'Come back here and choose Add a channel or group by chat ID.',
      ],
    },
  ],
};

export const PRIVATE_HELP_TITLE = "Don't see a private channel?";

const LIST = { margin: '6px 0 0', paddingLeft: 22, lineHeight: 1.7, listStyle: 'decimal' } as const;

export default function PrivateChannelHelp({ platform }: { platform: HelpPlatform }) {
  return (
    <details style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
      <summary style={{ cursor: 'pointer', color: 'var(--color-brand)', fontWeight: 500 }}>
        {PRIVATE_HELP_TITLE}
      </summary>
      {GUIDES[platform].map((guide) => (
        <div key={guide.heading ?? 'steps'} style={{ marginTop: 8 }}>
          {guide.heading && <p style={{ fontWeight: 600, color: 'var(--color-text)' }}>{guide.heading}</p>}
          <ol style={LIST}>
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ))}
    </details>
  );
}
