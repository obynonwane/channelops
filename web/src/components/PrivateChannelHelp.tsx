'use client';

import { useState } from 'react';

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
      steps: [
        'Use option A above: open the link and pick your group.',
        'A private group works the same as a public one. You only need to be able to add the bot.',
      ],
    },
    {
      heading: 'Private channel',
      steps: [
        'Use option C above: its link adds the bot to the channel as an admin.',
        'Post the /connect message in the channel.',
      ],
    },
  ],
};

export const PRIVATE_HELP_TITLE = "Don't see a private channel?";

function LockIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <rect x="3" y="7" width="10" height="7" rx="2" />
      <path d="M5.5 7V5a2.5 2.5 0 015 0v2" strokeLinecap="round" />
    </svg>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ marginLeft: 'auto', transition: 'transform 0.15s', transform: open ? 'rotate(180deg)' : 'none' }}
    >
      <path d="M3 5l4 4 4-4" />
    </svg>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {steps.map((step, i) => (
        <li key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', lineHeight: 1.55 }}>
          <span
            aria-hidden="true"
            style={{
              flex: 'none',
              width: 22,
              height: 22,
              borderRadius: 999,
              background: 'var(--color-brand-light)',
              color: 'var(--color-brand)',
              fontSize: 12,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {i + 1}
          </span>
          <span style={{ paddingTop: 1 }}>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export default function PrivateChannelHelp({ platform }: { platform: HelpPlatform }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      style={{
        fontSize: 13,
        color: 'var(--color-text-secondary)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        background: 'var(--color-surface-subtle)',
      }}
    >
      <summary
        style={{
          cursor: 'pointer',
          listStyle: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 14px',
          color: 'var(--color-text)',
          fontWeight: 500,
        }}
      >
        <span style={{ color: 'var(--color-brand)', display: 'flex' }}>
          <LockIcon />
        </span>
        {PRIVATE_HELP_TITLE}
        <Chevron open={open} />
      </summary>
      <div
        style={{
          padding: '4px 14px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          borderTop: '1px solid var(--color-border)',
          paddingTop: 12,
        }}
      >
        {GUIDES[platform].map((guide) => (
          <div key={guide.heading ?? 'steps'}>
            {guide.heading && (
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: 'var(--color-text-muted)',
                  marginBottom: 8,
                }}
              >
                {guide.heading}
              </p>
            )}
            <Steps steps={guide.steps} />
          </div>
        ))}
      </div>
    </details>
  );
}
