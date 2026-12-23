type Props = { hasLogo: boolean; slackNeedsReconnect: boolean };

const row: React.CSSProperties = { display: 'flex', gap: 12, fontSize: 13, alignItems: 'baseline' };
const name: React.CSSProperties = { width: 76, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0 };

export function WhatPartnersSee({ hasLogo, slackNeedsReconnect }: Props) {
  const rows: [string, string][] = [
    [
      'Slack',
      hasLogo
        ? 'Your name and your logo.'
        : 'Your name with the ChannelOps picture. Upload a logo above to show yours.',
    ],
    ['Teams', hasLogo ? 'Your name and your logo in the card.' : 'Your name in the card.'],
    ['Discord', 'Your name in the message, sent by the ChannelOps bot.'],
    ['WhatsApp', 'A shared number, with your name at the start of the message.'],
    ['Email', 'Sent in your name. Your own domain once you have added and checked it.'],
  ];
  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: '20px 24px',
        marginBottom: 16,
      }}
    >
      <p
        style={{
          fontSize: 11,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--color-text-disabled)',
          marginBottom: 16,
        }}
      >
        What partners see
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map(([platform, text]) => (
          <div key={platform} style={row}>
            <span style={name}>{platform}</span>
            <span style={{ flex: 1, color: 'var(--color-text)' }}>{text}</span>
          </div>
        ))}
      </div>
      {slackNeedsReconnect && (
        <p
          role="status"
          style={{
            marginTop: 14,
            padding: '10px 12px',
            borderRadius: 7,
            fontSize: 13,
            background: 'var(--color-warning-light)',
            border: '1px solid var(--color-warning)',
            color: 'var(--color-text)',
          }}
        >
          Your Slack connection was made before custom names and logos were supported. Reconnect Slack to show your name
          and logo.{' '}
          <a href="/settings/integrations" style={{ color: 'var(--color-accent)', fontWeight: 600 }}>
            Go to connections
          </a>
        </p>
      )}
      <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', marginTop: 12 }}>
        A Slack app under your own name is planned.
      </p>
    </div>
  );
}
