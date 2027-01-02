'use client';

import { useEffect, useState } from 'react';
import { branding } from '../lib/api';
import { TelegramPicture } from './TelegramPicture';

type Props = { logoUrl: string | null; canEdit: boolean };

const isStoredJpeg = (url: string | null) => !!url && /\/logos\/[^/]+\/[^/]+\.jpg$/.test(url);

export function TelegramBrandingSection({ logoUrl, canEdit }: Props) {
  const [ownBot, setOwnBot] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [aboutText, setAboutText] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    branding
      .getTelegram()
      .then((d) => {
        setDisplayName(d.displayName ?? '');
        setAboutText(d.aboutText ?? '');
        setOwnBot(d.ownBot === true);
        setLoaded(true);
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      await branding.saveTelegram({ displayName, aboutText });
      setMsg('Saved');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'We could not save the bot name. Try again.');
    }
    setSaving(false);
  };

  return (
    <div
      style={{
        marginTop: 24,
        marginBottom: 16,
        padding: '20px 24px',
        borderRadius: 10,
        border: '1px solid var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      <p style={{ fontWeight: 600, fontSize: 14, margin: '0 0 4px' }}>Telegram bot display name</p>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 16px' }}>
        Shown as the bot name in Telegram groups.
      </p>
      {loaded && <TelegramPicture ownBot={ownBot} logoUrl={logoUrl} jpeg={isStoredJpeg(logoUrl)} canEdit={canEdit} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          style={{
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            fontSize: 14,
            background: 'var(--color-surface-subtle)',
            color: 'var(--color-text)',
          }}
          placeholder="Display name (max 64 chars)"
          maxLength={64}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <input
          style={{
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            fontSize: 14,
            background: 'var(--color-surface-subtle)',
            color: 'var(--color-text)',
          }}
          placeholder="About text (max 120 chars)"
          maxLength={120}
          value={aboutText}
          onChange={(e) => setAboutText(e.target.value)}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            onClick={save}
            disabled={saving}
            style={{
              padding: '8px 18px',
              background: 'var(--color-brand-ink)',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontSize: 13,
              cursor: saving ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? 'Saving…' : 'Save bot name'}
          </button>
          {msg && (
            <span style={{ fontSize: 13, color: msg === 'Saved' ? 'var(--color-success)' : 'var(--color-error)' }}>
              {msg}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
