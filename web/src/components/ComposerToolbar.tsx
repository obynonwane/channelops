'use client';

import { useEffect, useState, useRef } from 'react';

const LIMITS: { platform: string; label: string; limit: number | null }[] = [
  { platform: 'sms', label: 'SMS', limit: 160 },
  { platform: 'whatsapp', label: 'WhatsApp', limit: 1024 },
  { platform: 'telegram', label: 'Telegram', limit: 4096 },
  { platform: 'discord', label: 'Discord', limit: 2000 },
  { platform: 'slack', label: 'Slack', limit: 3000 },
  { platform: 'email', label: 'Email', limit: null },
];

interface Props {
  text: string;
  activePlatforms?: string[]; // platforms selected for this announcement
  onCleanPaste?: (cleaned: string) => void;
  pastedHadFormatting?: boolean;
  rawPastedText?: string;
}

function getPlatformWarnings(text: string): string[] {
  const warnings: string[] = [];
  if (/__[^_]+__/.test(text) || /<u>/.test(text)) {
    warnings.push('Underline is not supported on Slack or WhatsApp — it renders as bold.');
  }
  if (/\[[^\]]+\]\([^)]+\)/.test(text)) {
    warnings.push('Hyperlink labels appear as plain URLs on WhatsApp.');
  }
  if (/^[-*] /m.test(text)) {
    warnings.push('Bullet lists appear as dashes on Telegram and WhatsApp.');
  }
  return warnings;
}

export function ComposerToolbar({ text, activePlatforms, onCleanPaste, pastedHadFormatting, rawPastedText }: Props) {
  const [showPasteBar, setShowPasteBar] = useState(false);

  useEffect(() => {
    if (pastedHadFormatting && rawPastedText) {
      setShowPasteBar(true);
    } else {
      setShowPasteBar(false);
    }
  }, [pastedHadFormatting, rawPastedText]);

  const len = text.length;
  const warnings = text.length > 0 ? getPlatformWarnings(text) : [];

  const visible = LIMITS.filter(
    (l) => !activePlatforms || activePlatforms.length === 0 || activePlatforms.includes(l.platform),
  ).filter((l) => l.limit !== null);

  if (visible.length === 0 && !showPasteBar && warnings.length === 0) return null;

  return (
    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Paste-and-clean bar */}
      {showPasteBar && onCleanPaste && rawPastedText && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 12px',
            background: 'rgba(59,130,246,0.06)',
            border: '1px solid rgba(59,130,246,0.2)',
            borderRadius: 7,
            fontSize: 13,
          }}
        >
          <span style={{ color: 'var(--color-text-secondary)', flex: 1 }}>Pasted text detected.</span>
          <button
            onClick={() => {
              const cleaned = rawPastedText
                .replace(/<[^>]*>/g, '')
                .replace(/\r\n/g, '\n')
                .replace(/\r/g, '\n')
                .replace(/[ \t]+$/gm, '')
                .replace(/\n{3,}/g, '\n\n')
                .trim();
              onCleanPaste(cleaned);
              setShowPasteBar(false);
            }}
            style={{
              padding: '4px 12px',
              borderRadius: 5,
              fontSize: 12,
              fontWeight: 500,
              background: 'rgba(59,130,246,0.12)',
              border: '1px solid rgba(59,130,246,0.3)',
              color: '#2563EB',
              cursor: 'pointer',
            }}
          >
            Clean up formatting ✦
          </button>
          <button
            onClick={() => setShowPasteBar(false)}
            style={{
              padding: '4px 10px',
              borderRadius: 5,
              fontSize: 12,
              background: 'none',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
          >
            Keep as-is
          </button>
        </div>
      )}

      {/* Per-platform character counts */}
      {visible.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {visible.map(({ platform, label, limit }) => {
            const over = limit !== null && len > limit;
            const near = limit !== null && len > limit * 0.8 && !over;
            const color = over ? '#DC2626' : near ? '#D97706' : 'var(--color-text-disabled)';
            const bg = over ? 'rgba(220,38,38,0.08)' : near ? 'rgba(217,119,6,0.08)' : 'transparent';
            const border = over ? 'rgba(220,38,38,0.2)' : near ? 'rgba(217,119,6,0.2)' : 'var(--color-border)';

            return (
              <span
                key={platform}
                title={`${label}: ${len.toLocaleString()} / ${limit?.toLocaleString()} characters`}
                style={{
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 4,
                  border: `1px solid ${border}`,
                  background: bg,
                  color,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{ fontWeight: 500 }}>{label}</span>
                <span>
                  {len.toLocaleString()}/{limit?.toLocaleString()}
                </span>
                {platform === 'sms' && limit !== null && len > limit && (
                  <span style={{ fontWeight: 600 }}>({Math.ceil(len / 153)} parts)</span>
                )}
                {over && <span>✗</span>}
                {near && <span>⚠</span>}
              </span>
            );
          })}
        </div>
      )}

      {/* Platform formatting warnings */}
      {warnings.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {warnings.map((w) => (
            <div
              key={w}
              style={{
                fontSize: 11,
                color: '#92400E',
                background: 'rgba(251,191,36,0.1)',
                border: '1px solid rgba(251,191,36,0.3)',
                borderRadius: 5,
                padding: '4px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>⚠</span>
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Hook: detect paste with HTML formatting in a textarea */
export function usePasteDetector(onPaste: (raw: string, hadFormatting: boolean) => void) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    function handlePaste(e: ClipboardEvent) {
      const html = e.clipboardData?.getData('text/html') ?? '';
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const hadFormatting = html.length > 0 && html !== text && text.length >= 100;
      onPaste(text, hadFormatting);
    }

    el.addEventListener('paste', handlePaste);
    return () => el.removeEventListener('paste', handlePaste);
  }, [onPaste]);

  return ref;
}
