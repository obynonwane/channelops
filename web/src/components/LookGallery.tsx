'use client';

import { EMAIL_LOOKS, type EmailLook } from '../lib/email-looks';
import { newDesign, type DesignContent } from '../lib/email-designs-api';

const muted = { color: 'var(--color-text-secondary)' } as const;

/** A small drawing of an email in the look: the page, the message card, a heading, a few lines and a button. */
export function DesignThumb({ content, small = false }: { content: DesignContent; small?: boolean }) {
  const { page, card, accent, text } = content.colors;
  const line = (w: string) => ({ height: 5, width: w, borderRadius: 3, background: text, opacity: 0.22 });
  return (
    <div style={{ background: page, padding: small ? 8 : 14, borderRadius: 10, overflow: 'hidden' }} aria-hidden="true">
      {content.header.background && (
        <div
          style={{
            background: content.header.background,
            color: content.header.textColor ?? '#fff',
            fontSize: 7,
            textAlign: 'center',
            padding: '4px 0',
            marginBottom: 4,
            borderRadius: 4,
            minHeight: 8,
          }}
        >
          {content.header.text}
        </div>
      )}
      <div
        style={{
          background: card,
          borderRadius: 8,
          padding: '14px 14px 16px',
          border: `1px solid ${text}1A`,
          display: 'grid',
          gap: 7,
        }}
      >
        <div style={{ height: 3, width: 22, background: accent, borderRadius: 2 }} />
        <div
          style={{
            fontFamily: content.font === 'serif' ? 'Georgia, serif' : 'inherit',
            fontWeight: content.font === 'serif' ? 400 : 700,
            fontSize: 13,
            color: text,
            lineHeight: 1.2,
          }}
        >
          Your message
        </div>
        <div style={line('92%')} />
        <div style={line('78%')} />
        <div style={{ height: 14, width: 54, background: accent, borderRadius: 5, marginTop: 4 }} />
      </div>
      {content.footer.background && (
        <div
          style={{
            background: content.footer.background,
            color: content.footer.textColor ?? '#fff',
            fontSize: 6,
            textAlign: 'center',
            padding: '4px 0',
            marginTop: 4,
            borderRadius: 4,
            minHeight: 8,
          }}
        >
          {content.footer.text}
        </div>
      )}
    </div>
  );
}

/** Pick a look to start from, or a blank design. */
export const BLANK_NAME = 'New design';

export default function LookGallery({
  onPick,
  onCancel,
}: {
  onPick: (name: string, content: DesignContent) => void;
  onCancel: () => void;
}) {
  const choose = (l: EmailLook) => onPick(l.name, l.content);
  return (
    <section aria-label="Start from a look" className="space-y-5">
      <div>
        <h2 className="text-lg font-bold">Start from a look</h2>
        <p className="text-sm mt-1" style={muted}>
          Pick one to begin with. You can change every colour, the logo and the top and bottom afterwards.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {EMAIL_LOOKS.map((l) => (
          <li key={l.key}>
            <button
              type="button"
              onClick={() => choose(l)}
              className="w-full text-left rounded-xl border p-2 transition-shadow hover:shadow-md"
              style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
            >
              <DesignThumb content={l.content} />
              <div className="px-1 pt-2 pb-1">
                <div className="text-sm font-semibold">{l.name}</div>
                <div className="text-xs" style={muted}>
                  {l.blurb}
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-3">
        <button type="button" className="btn btn-secondary" onClick={() => onPick(BLANK_NAME, newDesign())}>
          Start blank
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
