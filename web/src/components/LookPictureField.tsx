'use client';

import { useRef, useState } from 'react';
import { LibraryChoice } from './PictureLibrary';

const MAX_BYTES = 1024 * 1024;
export type PictureRules = {
  types: string[];
  maxBytes: number;
  description: string;
  wrongType: string;
  tooBig: string;
};
const LOOK_RULES: PictureRules = {
  types: ['image/png', 'image/jpeg'],
  maxBytes: MAX_BYTES,
  description: 'PNG or JPG, up to 1 MB. A small square picture works best.',
  wrongType: 'Use a PNG or JPG picture.',
  tooBig: 'That picture is larger than 1 MB. Use a smaller one.',
};
const muted = { color: 'var(--color-text-secondary)' } as const;
const button =
  'px-3 py-1.5 rounded-lg text-sm font-semibold disabled:opacity-50 border border-[var(--color-border)] bg-[var(--color-surface-subtle)]';

function problemWith(file: File, rules: PictureRules): string | null {
  if (!rules.types.includes(file.type)) return rules.wrongType;
  return file.size > rules.maxBytes ? rules.tooBig : null;
}

function AddressBox({
  value,
  label,
  forceOpen,
  onType,
}: {
  value: string;
  label: string;
  forceOpen: boolean;
  onType: (v: string) => void;
}) {
  const [open, setOpen] = useState(Boolean(value));
  if (open || forceOpen) {
    return (
      <label className="block">
        <span style={muted}>{label}</span>
        <input className="field" value={value} onChange={(e) => onType(e.target.value)} />
      </label>
    );
  }
  return (
    <button type="button" className="underline underline-offset-2 text-sm" style={muted} onClick={() => setOpen(true)}>
      Or paste a picture address
    </button>
  );
}

function Thumb({ value, broken, onBroken }: { value: string; broken: boolean; onBroken: () => void }) {
  return (
    <>
      {value && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={value}
          alt="Picture preview"
          onError={onBroken}
          className="h-12 w-12 rounded-lg object-contain"
          style={{ border: '1px solid var(--color-border)', background: 'var(--color-surface-subtle)' }}
        />
      ) : (
        <div
          role="img"
          aria-label="No picture yet"
          className="h-12 w-12 rounded-lg flex items-center justify-center"
          style={{ border: '1px dashed var(--color-border-strong)', color: 'var(--color-text-disabled)' }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
            <circle cx="7" cy="8" r="1.3" />
            <path d="m3 15 4.5-4.5 3 3L13 11l4 4" />
          </svg>
        </div>
      )}
    </>
  );
}

/** A small picture for a look: upload one, or paste an https address. `upload` is null while there is nowhere to send it. */
export default function LookPictureField({
  value,
  onChange,
  upload,
  whyNot,
  addressLabel,
  rules = LOOK_RULES,
}: {
  value: string;
  onChange: (url: string) => void;
  upload: ((file: File) => Promise<string>) | null;
  whyNot?: string;
  addressLabel?: string;
  /** What may be uploaded. A picture that is only ever uploaded, never pasted, has no address box. */
  rules?: PictureRules;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [broken, setBroken] = useState(false);

  async function chosen(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file || !upload) return;
    const problem = problemWith(file, rules);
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
        <Thumb value={value} broken={broken} onBroken={() => setBroken(true)} />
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
          accept={rules.types.join(',')}
          aria-label="Choose a picture"
          hidden
          onChange={(e) => void chosen(e.target.files?.[0])}
        />
      </div>
      <p className="text-xs" style={muted}>
        {!upload && whyNot ? `${whyNot} ` : ''}
        {rules.description}
      </p>
      <LibraryChoice
        buttonClass={button}
        onPick={(url) => {
          setBroken(false);
          setError('');
          onChange(url);
        }}
      />
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {addressLabel && (
        <AddressBox
          value={value}
          label={addressLabel}
          forceOpen={broken || !upload}
          onType={(v) => {
            setBroken(false);
            setError('');
            onChange(v);
          }}
        />
      )}
    </div>
  );
}
