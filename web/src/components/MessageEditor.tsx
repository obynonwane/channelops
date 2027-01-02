'use client';

import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { CHAR_LIMITS, getPlatformWarnings } from '../lib/message-preview';

const DEFAULT_PLACEHOLDER =
  'Write your message in Markdown.\n\nSako formats it for each platform for you: Slack, Telegram, WhatsApp and more.';

function isInsideMarker(text: string, pos: number, marker: string): boolean {
  const esc = marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const count = (text.slice(0, pos).match(new RegExp(esc, 'g')) ?? []).length;
  return count % 2 === 1;
}

function ToolBtn({
  title: t,
  onClick,
  children,
  active,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={t}
      onClick={onClick}
      style={{
        padding: '4px 8px',
        borderRadius: 5,
        border: `1px solid ${active ? 'rgba(var(--color-brand-rgb), 0.25)' : 'transparent'}`,
        background: active ? 'rgba(var(--color-brand-rgb), 0.08)' : 'none',
        cursor: 'pointer',
        color: active ? 'var(--color-brand)' : 'var(--color-text-secondary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'all 100ms',
      }}
      onMouseEnter={(e) => {
        if (!active) {
          e.currentTarget.style.background = 'var(--color-surface-subtle)';
          e.currentTarget.style.borderColor = 'var(--color-border)';
        }
      }}
      onMouseLeave={(e) => {
        if (!active) {
          e.currentTarget.style.background = 'none';
          e.currentTarget.style.borderColor = 'transparent';
        }
      }}
    >
      {children}
    </button>
  );
}

function cleanedPaste(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function CleanPasteButton({ text, onClean }: { text: string; onClean: (cleaned: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onClean(cleanedPaste(text))}
      style={{
        fontSize: 11,
        padding: '3px 10px',
        borderRadius: 5,
        background: 'rgba(59,130,246,0.1)',
        border: '1px solid rgba(59,130,246,0.25)',
        color: '#2563EB',
        cursor: 'pointer',
        fontWeight: 500,
        whiteSpace: 'nowrap',
      }}
    >
      Clean paste ✦
    </button>
  );
}

function FormattingButtons({
  source,
  setSource,
  textareaRef,
  wrap,
  linePrefix,
  active,
}: {
  source: string;
  setSource: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  wrap: (before: string, after?: string) => void;
  linePrefix: (prefix: string) => void;
  active: { bold: boolean; italic: boolean; code: boolean; strike: boolean };
}) {
  const { bold: fmtBold, italic: fmtItalic, code: fmtCode, strike: fmtStrike } = active;
  return (
    <>
      <ToolBtn title="Bold" onClick={() => wrap('**', '**')} active={fmtBold}>
        <span style={{ fontFamily: 'Georgia, serif', fontWeight: 900, fontSize: 14, lineHeight: 1 }}>B</span>
      </ToolBtn>
      <ToolBtn title="Italic" onClick={() => wrap('*', '*')} active={fmtItalic}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 14, lineHeight: 1 }}>I</span>
      </ToolBtn>
      <ToolBtn title="Inline code" onClick={() => wrap('`', '`')} active={fmtCode}>
        <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{`<>`}</span>
      </ToolBtn>
      <ToolBtn title="Link" onClick={() => wrap('[', '](url)')}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5.5 8.5a3.5 3.5 0 005 0l1.5-1.5a3.5 3.5 0 00-5-5L5.5 3.5" />
          <path d="M8.5 5.5a3.5 3.5 0 00-5 0L2 7a3.5 3.5 0 005 5l1.5-1.5" />
        </svg>
      </ToolBtn>

      <div style={{ width: 1, height: 16, background: 'var(--color-border)', margin: '0 3px', flexShrink: 0 }} />

      <ToolBtn title="Bullet list" onClick={() => linePrefix('- ')}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        >
          <circle cx="2" cy="4" r="1" fill="currentColor" stroke="none" />
          <path d="M5 4h7" />
          <circle cx="2" cy="8" r="1" fill="currentColor" stroke="none" />
          <path d="M5 8h7" />
          <circle cx="2" cy="12" r="1" fill="currentColor" stroke="none" />
          <path d="M5 12h5" />
        </svg>
      </ToolBtn>
      <ToolBtn title="Numbered list" onClick={() => linePrefix('1. ')}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <text x="1" y="6" fontSize="5" fontWeight="bold" fill="currentColor" stroke="none">
            1.
          </text>
          <text x="1" y="11" fontSize="5" fontWeight="bold" fill="currentColor" stroke="none">
            2.
          </text>
          <path d="M7 4h5" strokeWidth="1.7" />
          <path d="M7 9h5" strokeWidth="1.7" />
        </svg>
      </ToolBtn>
      <ToolBtn title="Heading" onClick={() => linePrefix('## ')}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1 }}>H</span>
      </ToolBtn>

      <div style={{ width: 1, height: 16, background: 'var(--color-border)', margin: '0 3px', flexShrink: 0 }} />

      <ToolBtn
        title="Code block"
        onClick={() => {
          const el = textareaRef.current;
          if (!el) return;
          const s = el.selectionStart,
            e = el.selectionEnd;
          const sel = source.slice(s, e);
          const block = sel ? `\`\`\`\n${sel}\n\`\`\`` : '```\ncode here\n```';
          const prefix = s > 0 && source[s - 1] !== '\n' ? '\n' : '';
          setSource(source.slice(0, s) + prefix + block + source.slice(e));
          setTimeout(() => {
            el.focus();
            el.setSelectionRange(s + prefix.length + 4, s + prefix.length + 4 + (sel || 'code here').length);
          }, 0);
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4.5 4L1.5 7l3 3" />
          <path d="M9.5 4l3 3-3 3" />
          <path d="M8 2l-2 10" strokeWidth="1.4" />
        </svg>
      </ToolBtn>
      <ToolBtn title="Blockquote" onClick={() => linePrefix('> ')}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 3h10" />
          <path d="M2 7h8" />
          <path d="M2 11h6" />
          <path d="M0.5 4v6" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </ToolBtn>
      <ToolBtn title="Strikethrough" onClick={() => wrap('~~', '~~')} active={fmtStrike}>
        <span style={{ fontSize: 13, textDecoration: 'line-through', lineHeight: 1, fontWeight: 500 }}>S</span>
      </ToolBtn>
    </>
  );
}

function EditorFooter({
  warnings,
  len,
  tightestLimit,
  counterColor,
}: {
  warnings: string[];
  len: number;
  tightestLimit: number | null;
  counterColor: string;
}) {
  return (
    <>
      {warnings.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
          {warnings.map((w) => (
            <div
              key={w}
              style={{
                fontSize: 11,
                color: '#92400E',
                background: 'rgba(251,191,36,0.08)',
                border: '1px solid rgba(251,191,36,0.25)',
                borderRadius: 6,
                padding: '5px 12px',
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

      {len > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
          <span
            style={{
              fontSize: 11,
              color: counterColor,
              fontVariantNumeric: 'tabular-nums',
              transition: 'color 150ms',
            }}
          >
            {len.toLocaleString()} chars{tightestLimit ? ` / ${tightestLimit.toLocaleString()} limit` : ''}
            {tightestLimit && len > tightestLimit ? ' — over limit' : ''}
          </span>
        </div>
      )}
    </>
  );
}

function limitInfo(platforms: string[], len: number) {
  const tightestLimit =
    platforms
      .map((p) => CHAR_LIMITS[p])
      .filter((l): l is number => l !== null && l !== undefined)
      .sort((a, b) => a - b)[0] ?? null;
  if (!tightestLimit) return { tightestLimit, counterColor: 'var(--color-text-muted)' };
  if (len > tightestLimit) return { tightestLimit, counterColor: '#DC2626' };
  return { tightestLimit, counterColor: len > tightestLimit * 0.8 ? '#D97706' : 'var(--color-text-muted)' };
}

function shownWarnings(source: string, show: boolean): string[] {
  return show && source.length > 0 ? getPlatformWarnings(source) : [];
}

export function MessageEditor({
  source,
  setSource,
  platforms,
  onFocusChange,
  aiButton,
  aiPanel,
  label = 'Message',
  placeholder = DEFAULT_PLACEHOLDER,
  rows = 18,
  minHeight = 340,
  showWarnings = true,
}: {
  source: string;
  setSource: (value: string) => void;
  platforms: string[];
  onFocusChange?: (focused: boolean) => void;
  aiButton?: ReactNode;
  aiPanel?: ReactNode;
  label?: string;
  placeholder?: string;
  rows?: number;
  minHeight?: number;
  showWarnings?: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [cursorPos, setCursorPos] = useState(0);
  const [pastedHadFormatting, setPastedHadFormatting] = useState(false);
  const [rawPastedText, setRawPastedText] = useState('');

  const len = source.length;
  const warnings = shownWarnings(source, showWarnings);
  const { tightestLimit, counterColor } = limitInfo(platforms, len);
  const fmtBold = isInsideMarker(source, cursorPos, '**');
  const fmtItalic = !fmtBold && isInsideMarker(source, cursorPos, '*');
  const fmtCode = isInsideMarker(source, cursorPos, '`');
  const fmtStrike = isInsideMarker(source, cursorPos, '~~');

  function wrap(before: string, after = before) {
    const el = textareaRef.current;
    if (!el) return;
    const s = el.selectionStart,
      e = el.selectionEnd;
    const sel = source.slice(s, e) || 'text';
    setSource(source.slice(0, s) + before + sel + after + source.slice(e));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + sel.length);
    }, 0);
  }
  function linePrefix(prefix: string) {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart;
    const ls = source.lastIndexOf('\n', pos - 1) + 1;
    setSource(source.slice(0, ls) + prefix + source.slice(ls));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(ls + prefix.length, ls + prefix.length);
    }, 0);
  }

  return (
    <div style={{ marginBottom: 20 }}>
      <label
        style={{
          display: 'block',
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: 'var(--color-text-secondary)',
          marginBottom: 6,
        }}
      >
        {label}
      </label>

      <div
        style={{
          border: '1.5px solid var(--color-border)',
          borderRadius: 9,
          background: 'var(--color-surface)',
          overflow: 'hidden',
          transition: 'border-color 150ms',
        }}
        onFocusCapture={(e) => {
          if (e.target !== e.currentTarget)
            (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--color-brand)';
        }}
        onBlurCapture={(e) => {
          (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--color-border)';
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flexWrap: 'wrap',
            padding: '6px 10px',
            borderBottom: '1px solid var(--color-border)',
            background: 'var(--color-bg)',
          }}
        >
          <FormattingButtons
            source={source}
            setSource={setSource}
            textareaRef={textareaRef}
            wrap={wrap}
            linePrefix={linePrefix}
            active={{ bold: fmtBold, italic: fmtItalic, code: fmtCode, strike: fmtStrike }}
          />

          {pastedHadFormatting && rawPastedText && (
            <CleanPasteButton
              text={rawPastedText}
              onClean={(cleaned) => {
                setSource(cleaned);
                setPastedHadFormatting(false);
              }}
            />
          )}
          <div style={{ flex: 1 }} />
          {aiButton}
        </div>

        {aiPanel}

        <textarea
          ref={textareaRef}
          rows={rows}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          onPaste={(e) => {
            const html = e.clipboardData.getData('text/html');
            const text = e.clipboardData.getData('text/plain');
            if (html && html !== text && text.length >= 100) {
              setRawPastedText(text);
              setPastedHadFormatting(true);
            } else {
              setPastedHadFormatting(false);
            }
          }}
          onFocus={() => onFocusChange?.(true)}
          onBlur={() => onFocusChange?.(false)}
          onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart)}
          onMouseUp={(e) => setCursorPos(e.currentTarget.selectionStart)}
          onClick={(e) => setCursorPos(e.currentTarget.selectionStart)}
          placeholder={placeholder}
          style={{
            width: '100%',
            padding: '16px 18px',
            boxSizing: 'border-box',
            border: 'none',
            outline: 'none',
            resize: 'vertical',
            fontSize: 14,
            lineHeight: 1.75,
            fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", ui-monospace, monospace',
            color: 'var(--color-text)',
            background: 'var(--color-surface)',
            minHeight,
          }}
        />
      </div>

      <EditorFooter warnings={warnings} len={len} tightestLimit={tightestLimit} counterColor={counterColor} />
    </div>
  );
}
