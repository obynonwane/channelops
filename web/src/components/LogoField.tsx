'use client';

import { useRef, useState } from 'react';
import { branding } from '../lib/api';

const MAX_BYTES = 1024 * 1024;

type Props = { logoUrl: string | null; canEdit: boolean; onChange: (url: string | null) => void };

const button: React.CSSProperties = {
  padding: '7px 14px',
  borderRadius: 7,
  fontSize: 13,
  fontWeight: 600,
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface-subtle)',
  color: 'var(--color-text-secondary)',
};

function problemWith(file: File): string | null {
  if (file.type !== 'image/png' && file.type !== 'image/jpeg') return 'Use a PNG or JPG picture.';
  if (file.size > MAX_BYTES) return 'That picture is larger than 1 MB. Use a smaller one.';
  return null;
}

export function LogoField({ logoUrl, canEdit, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [broken, setBroken] = useState(false);

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setError('');
    setBroken(false);
    try {
      onChange(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function chosen(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    const problem = problemWith(file);
    if (problem) return setError(problem);
    void run(async () => (await branding.uploadLogo(file)).logoUrl);
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        {logoUrl ? (
          <img
            src={logoUrl}
            alt="Your logo"
            onError={() => setBroken(true)}
            style={{
              width: 56,
              height: 56,
              objectFit: 'contain',
              borderRadius: 8,
              border: '1px solid var(--color-border)',
              background: 'var(--color-surface-subtle)',
            }}
          />
        ) : (
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 8,
              border: '1px dashed var(--color-border)',
              color: 'var(--color-text-disabled)',
              fontSize: 11,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            No logo
          </div>
        )}
        {canEdit && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy} style={button} onClick={() => input.current?.click()}>
              {busy ? 'Working…' : logoUrl ? 'Replace' : 'Upload a logo'}
            </button>
            {logoUrl && (
              <button
                type="button"
                disabled={busy}
                style={{ ...button, color: 'var(--color-error)' }}
                onClick={() =>
                  void run(async () => {
                    await branding.removeLogo();
                    return null;
                  })
                }
              >
                Remove
              </button>
            )}
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg"
              aria-label="Choose a logo"
              style={{ display: 'none' }}
              onChange={(e) => chosen(e.target.files?.[0])}
            />
          </div>
        )}
      </div>
      <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', marginTop: 8, lineHeight: 1.5 }}>
        A square PNG or JPG, up to 1 MB. Partners see it next to your name in Slack and in Teams cards.
      </p>
      {broken && !error && (
        <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>
          We could not load your saved logo. Upload it again.
        </p>
      )}
      {error && (
        <p role="alert" style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>
          {error}
        </p>
      )}
    </div>
  );
}
