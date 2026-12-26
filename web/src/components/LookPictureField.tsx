'use client';

import { useRef, useState } from 'react';

const MAX_BYTES = 1024 * 1024;
const muted = { color: 'var(--color-text-secondary)' } as const;
const field = 'w-full rounded-lg px-3 py-2 text-sm';
const fieldStyle = { border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' } as const;
const button =
  'px-3 py-1.5 rounded-lg text-sm font-semibold disabled:opacity-50 border border-[var(--color-border)] bg-[var(--color-surface-subtle)]';

function problemWith(file: File): string | null {
  if (file.type !== 'image/png' && file.type !== 'image/jpeg') return 'Use a PNG or JPG picture.';
  if (file.size > MAX_BYTES) return 'That picture is larger than 1 MB. Use a smaller one.';
  return null;
}

/** A small picture for a look: upload one, or paste an https address. `upload` is null while there is nowhere to send it. */
export default function LookPictureField({
  value,
  onChange,
  upload,
  whyNot,
  addressLabel,
}: {
  value: string;
  onChange: (url: string) => void;
  upload: ((file: File) => Promise<string>) | null;
  whyNot?: string;
  addressLabel: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [broken, setBroken] = useState(false);

  async function chosen(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file || !upload) return;
    const problem = problemWith(file);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    setBroken(false);
    try {
      onChange(await upload(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-sm space-y-2">
      <div className="flex items-center gap-3">
        {value && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value}
            alt="Picture preview"
            onError={() => setBroken(true)}
            className="h-12 w-12 rounded-lg object-contain"
            style={{ border: '1px solid var(--color-border)', background: 'var(--color-surface-subtle)' }}
          />
        ) : (
          <div
            className="h-12 w-12 rounded-lg flex items-center justify-center text-[11px]"
            style={{ border: '1px dashed var(--color-border)', color: 'var(--color-text-disabled)' }}
          >
            No picture
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className={button}
            disabled={busy || !upload}
            style={muted}
            onClick={() => input.current?.click()}
          >
            {busy ? 'Working…' : 'Upload a picture'}
          </button>
          {value && (
            <button
              type="button"
              className={button}
              style={muted}
              disabled={busy}
              onClick={() => {
                setError('');
                onChange('');
              }}
            >
              Remove
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg"
          aria-label="Choose a picture"
          hidden
          onChange={(e) => void chosen(e.target.files?.[0])}
        />
      </div>
      <p className="text-xs" style={muted}>
        {!upload && whyNot ? `${whyNot} ` : ''}PNG or JPG, up to 1 MB. A small square picture works best.
      </p>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <label className="block">
        <span style={muted}>{addressLabel}</span>
        <input
          className={field}
          style={fieldStyle}
          value={value}
          onChange={(e) => {
            setBroken(false);
            setError('');
            onChange(e.target.value);
          }}
        />
      </label>
    </div>
  );
}
