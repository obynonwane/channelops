'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { Band, DesignContent } from '../lib/email-designs-api';
import LookPictureField, { type PictureRules } from './LookPictureField';

const muted = { color: 'var(--color-text-secondary)' } as const;
const PICTURES: PictureRules = {
  types: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
  maxBytes: 5 * 1024 * 1024,
  description: 'PNG, JPG, GIF or WebP, up to 5 MB.',
  wrongType: 'Use a PNG, JPG, GIF or WebP picture.',
  tooBig: 'That picture is larger than 5 MB. Use a smaller one.',
};
const HEX = /^#[0-9a-fA-F]{6}$/;

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = HEX.test(text);
  return (
    <label className="flex items-center gap-3 text-sm">
      <input
        type="color"
        aria-label={label}
        value={HEX.test(value) ? value : '#000000'}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        style={{ width: 40, height: 32, padding: 0, border: '1px solid var(--color-border)', borderRadius: 8 }}
      />
      <span className="flex-1">{label}</span>
      <input
        className="field"
        style={{ width: 100, borderColor: valid ? undefined : 'var(--color-error)' }}
        value={text}
        aria-label={`${label} code`}
        aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value);
          if (HEX.test(e.target.value)) onChange(e.target.value.toUpperCase());
        }}
      />
    </label>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="card p-5 space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && (
          <p className="text-xs mt-0.5" style={muted}>
            {hint}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: { value: T; text: string; style?: React.CSSProperties }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border border-[var(--color-border)] overflow-hidden text-sm"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
          className="px-3 py-1.5 font-semibold"
          style={{
            background: value === o.value ? 'var(--color-accent)' : 'var(--color-surface)',
            color: value === o.value ? '#fff' : 'var(--color-text-secondary)',
            ...o.style,
          }}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

type Backdrop = 'none' | 'colour' | 'picture';
const backdropOf = (band: Band): Backdrop => (band.imageUrl ? 'picture' : band.background !== null ? 'colour' : 'none');

function BandEditor({
  name,
  band,
  mode,
  onMode,
  onChange,
  upload,
}: {
  name: 'top' | 'bottom';
  band: Band;
  mode: Backdrop;
  onMode: (m: Backdrop) => void;
  onChange: (b: Band) => void;
  upload: (file: File) => Promise<string>;
}) {
  function pick(next: Backdrop) {
    onMode(next);
    if (next === 'none') onChange({ ...band, background: null, imageUrl: null, textColor: null });
    if (next === 'colour') onChange({ ...band, background: band.background ?? '#1F1F1F', imageUrl: null });
    if (next === 'picture') onChange({ ...band, background: null });
  }
  return (
    <div className="space-y-4">
      <label className="block text-sm">
        <span style={muted}>Text at the {name}</span>
        <input
          className="field"
          maxLength={500}
          value={band.text}
          onChange={(e) => onChange({ ...band, text: e.target.value })}
        />
      </label>
      <div className="space-y-2">
        <span className="block text-sm" style={muted}>
          Background
        </span>
        <Segmented
          label={`Background of the ${name}`}
          value={mode}
          onPick={pick}
          options={[
            { value: 'none', text: 'None' },
            { value: 'colour', text: 'Colour' },
            { value: 'picture', text: 'Picture' },
          ]}
        />
      </div>
      {mode === 'colour' && band.background !== null && (
        <ColourField
          label="Background"
          value={band.background}
          onChange={(v) => onChange({ ...band, background: v })}
        />
      )}
      {mode === 'picture' && (
        <LookPictureField
          value={band.imageUrl ?? ''}
          onChange={(url) => onChange({ ...band, imageUrl: url || null })}
          upload={upload}
          rules={PICTURES}
        />
      )}
      {mode !== 'none' && (
        <ColourField
          label="Text colour"
          value={band.textColor ?? '#FFFFFF'}
          onChange={(v) => onChange({ ...band, textColor: v })}
        />
      )}
    </div>
  );
}

/** The fields of one design, grouped as the email is: look, top, bottom. */
export default function DesignEditor({
  content,
  onChange,
  upload,
}: {
  content: DesignContent;
  onChange: (c: DesignContent) => void;
  upload: (file: File) => Promise<string>;
}) {
  const colour = (key: keyof DesignContent['colors'], label: string) => (
    <ColourField
      label={label}
      value={content.colors[key]}
      onChange={(v) => onChange({ ...content, colors: { ...content.colors, [key]: v } })}
    />
  );
  const [tab, setTab] = useState<'look' | 'top' | 'bottom'>('look');
  const [modes, setModes] = useState<{ top: Backdrop; bottom: Backdrop }>(() => ({
    top: backdropOf(content.header),
    bottom: backdropOf(content.footer),
  }));
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex gap-1 border-b border-[var(--color-border)]">
        {(
          [
            ['look', 'Look'],
            ['top', 'Top'],
            ['bottom', 'Bottom'],
          ] as const
        ).map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`design-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="design-panel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            className="px-4 py-2 text-sm font-semibold -mb-px border-b-2"
            style={{
              borderColor: tab === id ? 'var(--color-accent)' : 'transparent',
              color: tab === id ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
            }}
          >
            {text}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="design-panel" aria-labelledby={`design-tab-${tab}`} className="space-y-4">
        {tab === 'look' && (
          <Section title="Colours and lettering" hint="The look of the whole email.">
            <div className="space-y-3">
              {colour('page', 'Page behind the message')}
              {colour('card', 'Message background')}
              {colour('accent', 'Buttons and links')}
              {colour('text', 'Text')}
            </div>
            <div className="border-t border-[var(--color-border)] pt-4 space-y-2">
              <span className="block text-sm" style={muted}>
                Lettering
              </span>
              <Segmented
                label="Lettering"
                value={content.font}
                onPick={(f) => onChange({ ...content, font: f })}
                options={[
                  { value: 'sans', text: 'Clean' },
                  { value: 'serif', text: 'Classic', style: { fontFamily: 'Georgia, serif' } },
                ]}
              />
            </div>
          </Section>
        )}
        {tab === 'top' && (
          <Section title="Top of the email" hint="Your logo, a line of text and a background.">
            <div className="space-y-2">
              <span className="block text-sm" style={muted}>
                Logo
              </span>
              <LookPictureField
                value={content.logoUrl ?? ''}
                onChange={(url) => onChange({ ...content, logoUrl: url || null })}
                upload={upload}
                rules={PICTURES}
              />
            </div>
            <div className="border-t border-[var(--color-border)] pt-4">
              <BandEditor
                name="top"
                band={content.header}
                mode={modes.top}
                onMode={(m) => setModes({ ...modes, top: m })}
                upload={upload}
                onChange={(b) => onChange({ ...content, header: b })}
              />
            </div>
          </Section>
        )}
        {tab === 'bottom' && (
          <Section title="Bottom of the email" hint="A line of text and a background, such as your address.">
            <BandEditor
              name="bottom"
              band={content.footer}
              mode={modes.bottom}
              onMode={(m) => setModes({ ...modes, bottom: m })}
              upload={upload}
              onChange={(b) => onChange({ ...content, footer: b })}
            />
          </Section>
        )}
      </div>
    </div>
  );
}
