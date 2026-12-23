'use client';

import { useState } from 'react';
import { branding } from '../lib/api';

type Props = { ownBot: boolean; logoUrl: string | null; jpeg: boolean; canEdit?: boolean };

const note: React.CSSProperties = {
  fontSize: 13,
  color: 'var(--color-text-secondary)',
  margin: '0 0 16px',
  lineHeight: 1.5,
};

export function TelegramPicture({ ownBot, logoUrl, jpeg, canEdit = true }: Props) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  if (!ownBot) {
    return (
      <p style={note}>
        Partners see ChannelOps as the bot&apos;s picture and your name as the first line of each message. A picture of
        your own needs your own Telegram bot.
      </p>
    );
  }
  if (!logoUrl) return <p style={note}>Upload a logo above to use it as your bot&apos;s picture.</p>;
  if (!canEdit) return null;
  if (!jpeg) {
    return <p style={note}>Telegram needs a JPG picture. Upload your logo as a JPG to use it for your bot.</p>;
  }

  async function apply() {
    setBusy(true);
    setResult(null);
    try {
      await branding.setTelegramPicture();
      setResult({ ok: true, text: 'Done. Telegram can take a few minutes to show it.' });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={apply}
        disabled={busy}
        style={{
          padding: '7px 14px',
          borderRadius: 7,
          fontSize: 13,
          fontWeight: 600,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface-subtle)',
          color: 'var(--color-text-secondary)',
        }}
      >
        {busy ? 'Working…' : 'Use my logo as the bot’s picture'}
      </button>
      {result && (
        <span role="status" style={{ fontSize: 13, color: result.ok ? 'var(--color-success)' : 'var(--color-error)' }}>
          {result.text}
        </span>
      )}
    </div>
  );
}
