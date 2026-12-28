'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { Band, DesignContent } from '../lib/email-designs-api';
import LookPictureField, { type PictureRules } from './LookPictureField';

const muted = { color: 'var(--color-text-secondary)' } as const;
const heading = 'text-xs font-bold uppercase tracking-wider';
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className={heading} style={muted}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function BandEditor({
  name,
  band,
  onChange,
  upload,
}: {
  name: 'top' | 'bottom';
  band: Band;
  onChange: (b: Band) => void;
  upload: (file: File) => Promise<string>;
}) {
  const coloured = band.background !== null;
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span style={muted}>Text at the {name}</span>
        <input
          className="field"
          maxLength={500}
          value={band.text}
          onChange={(e) => onChange({ ...band, text: e.target.value })}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={coloured}
          onChange={(e) => onChange({ ...band, background: e.target.checked ? '#1F1F1F' : null })}
        />
        Give it a colour
      </label>
      {band.background !== null && (
        <ColourField
          label="Background"
          value={band.background}
          onChange={(v) => onChange({ ...band, background: v })}
        />
      )}
      {(band.background !== null || band.imageUrl) && (
        <ColourField
          label="Text colour"
          value={band.textColor ?? '#FFFFFF'}
          onChange={(v) => onChange({ ...band, textColor: v })}
        />
      )}
      <LookPictureField
        value={band.imageUrl ?? ''}
        onChange={(url) => onChange({ ...band, imageUrl: url || null })}
        upload={upload}
        rules={PICTURES}
      />
    </div>
  );
}

/** The fields of one design: colours, lettering, logo, and the bands at the top and bottom. */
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
  return (
    <div className="space-y-6">
      <Section title="Colours">
        {colour('page', 'Page behind the message')}
        {colour('card', 'Message background')}
        {colour('accent', 'Buttons and links')}
        {colour('text', 'Text')}
      </Section>
      <Section title="Lettering">
        <div className="inline-flex rounded-lg border border-[var(--color-border)] overflow-hidden text-sm">
          {(['sans', 'serif'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={content.font === f}
              onClick={() => onChange({ ...content, font: f })}
              className="px-3 py-1.5 font-semibold"
              style={{
                background: content.font === f ? 'var(--color-accent)' : 'var(--color-surface)',
                color: content.font === f ? '#fff' : 'var(--color-text-secondary)',
                fontFamily: f === 'serif' ? 'Georgia, serif' : 'inherit',
              }}
            >
              {f === 'sans' ? 'Clean' : 'Classic'}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Logo">
        <LookPictureField
          value={content.logoUrl ?? ''}
          onChange={(url) => onChange({ ...content, logoUrl: url || null })}
          upload={upload}
          rules={PICTURES}
        />
      </Section>
      <Section title="Top of the email">
        <BandEditor
          name="top"
          band={content.header}
          upload={upload}
          onChange={(b) => onChange({ ...content, header: b })}
        />
      </Section>
      <Section title="Bottom of the email">
        <BandEditor
          name="bottom"
          band={content.footer}
          upload={upload}
          onChange={(b) => onChange({ ...content, footer: b })}
        />
      </Section>
    </div>
  );
}
