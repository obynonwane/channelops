'use client';

import { useRef } from 'react';
import { CHAR_LIMITS, renderMarkdownPreview } from '../lib/message-preview';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../lib/platform';

function Ring({ pct, color, size = 30 }: { pct: number; color: string; size?: number }) {
  const r = (size - 5) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-border)" strokeWidth="3.5" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeDasharray={`${circ * Math.min(pct, 1)} ${circ}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray 150ms ease, stroke 150ms ease' }}
      />
    </svg>
  );
}

function ResizeHandle({
  width: previewWidth,
  onWidth: setPreviewWidth,
  top,
}: {
  width: number;
  onWidth: (width: number) => void;
  top: number;
}) {
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartWidthRef = useRef(340);

  return (
    <div
      style={{
        width: 12,
        flexShrink: 0,
        cursor: 'col-resize',
        position: 'sticky',
        top,
        height: `calc(100vh - ${top}px)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        transition: 'background 0.15s',
        zIndex: 10,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'rgba(var(--color-brand-rgb), 0.06)';
      }}
      onMouseLeave={(e) => {
        if (!isDraggingRef.current) e.currentTarget.style.background = 'transparent';
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        isDraggingRef.current = true;
        dragStartXRef.current = e.clientX;
        dragStartWidthRef.current = previewWidth;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onMove = (ev: MouseEvent) => {
          if (!isDraggingRef.current) return;
          const delta = dragStartXRef.current - ev.clientX;
          const next = Math.min(700, Math.max(220, dragStartWidthRef.current + delta));
          setPreviewWidth(next);
        };
        const onUp = () => {
          isDraggingRef.current = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      }}
    >
      <div
        style={{
          position: 'relative',
          width: 1,
          height: '100%',
          background: 'var(--color-border)',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%,-50%)',
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              style={{
                width: 3,
                height: 3,
                borderRadius: '50%',
                background: 'var(--color-text-secondary)',
                opacity: 0.4,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function PanelHeader({
  platforms: previewPlatforms,
  platform: previewPlatform,
  onPlatform: setPreviewPlatform,
  loading: channelsLoading,
}: {
  platforms: string[];
  platform: string;
  onPlatform: (platform: string) => void;
  loading: boolean;
}) {
  return (
    <div style={{ padding: '20px 20px 14px', borderBottom: '1px solid var(--color-border)', flexShrink: 0 }}>
      <p
        style={{
          margin: '0 0 10px',
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: 'var(--color-text-secondary)',
        }}
      >
        Live preview
      </p>
      {channelsLoading ? (
        <div style={{ height: 28, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              border: '2px solid var(--color-border)',
              borderTopColor: 'var(--color-brand)',
              display: 'inline-block',
              animation: 'spin 0.7s linear infinite',
            }}
          />
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Loading channels…</span>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {previewPlatforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreviewPlatform(p)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 9px',
                borderRadius: 5,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                transition: 'all 100ms',
                background: previewPlatform === p ? 'var(--color-brand)' : 'var(--color-surface)',
                color: previewPlatform === p ? '#fff' : 'var(--color-text-secondary)',
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: previewPlatform === p ? 'rgba(255,255,255,0.7)' : (PLATFORM_COLORS[p] ?? '#6B7280'),
                  flexShrink: 0,
                }}
              />
              {PLATFORM_LABELS[p] ?? p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const TONES = {
  over: { bg: 'rgba(220,38,38,0.1)', color: '#DC2626', border: 'rgba(220,38,38,0.3)', bar: '#DC2626' },
  near: { bg: 'rgba(217,119,6,0.1)', color: '#D97706', border: 'rgba(217,119,6,0.3)', bar: '#D97706' },
  ok: {
    bg: 'var(--color-surface-subtle)',
    color: 'var(--color-text-disabled)',
    border: 'var(--color-border)',
    bar: '#059669',
  },
};

function toneOf(len: number, limit: number) {
  if (len > limit) return TONES.over;
  return len > limit * 0.8 ? TONES.near : TONES.ok;
}

function LimitBadge({ platform, len }: { platform: string; len: number }) {
  const limit = CHAR_LIMITS[platform];
  if (limit === null || limit === undefined) return null;
  const tone = toneOf(len, limit);
  return (
    <span
      style={{
        fontSize: 10,
        padding: '1px 7px',
        borderRadius: 4,
        fontWeight: 600,
        background: tone.bg,
        color: tone.color,
        border: `1px solid ${tone.border}`,
      }}
    >
      {len}/{limit}
      {platform === 'sms' && len > 0 && ` · ${Math.ceil(len / 153)}pt`}
    </span>
  );
}

function LimitRow({ platform: p, len }: { platform: string; len: number }) {
  const lim = CHAR_LIMITS[p] as number;
  const pct = Math.min(len / lim, 1);
  const over = len > lim;
  const bar = toneOf(len, lim).bar;
  const isSms = p === 'sms';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Ring pct={pct} color={bar} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontWeight: 500 }}>
            {PLATFORM_LABELS[p] ?? p}
            {isSms && <span style={{ fontSize: 10, color: 'var(--color-text-muted)', marginLeft: 4 }}>(per seg)</span>}
          </span>
          <span
            style={{
              fontSize: 11,
              color: over ? '#DC2626' : 'var(--color-text-muted)',
              fontWeight: over ? 700 : 400,
              whiteSpace: 'nowrap',
            }}
          >
            {len}/{lim}
            {isSms && len > 0 ? ` · ${Math.ceil(len / 153)}` : ''}
            {over ? ' ✗' : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

function PreviewCard({ source, platform: previewPlatform }: { source: string; platform: string }) {
  const len = source.length;
  return (
    <div style={{ flex: 1, padding: '16px 20px', overflowY: 'auto' }}>
      {source.trim() ? (
        <div
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '10px 14px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'var(--color-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: PLATFORM_COLORS[previewPlatform] ?? '#6B7280',
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--color-text-secondary)',
                }}
              >
                {PLATFORM_LABELS[previewPlatform] ?? previewPlatform}
              </span>
            </div>
            <LimitBadge platform={previewPlatform} len={len} />
          </div>
          <div
            style={{
              padding: '14px',
              fontSize: 13,
              lineHeight: 1.65,
              color: 'var(--color-text)',
              wordBreak: 'break-word',
            }}
            dangerouslySetInnerHTML={{ __html: renderMarkdownPreview(source) }}
          />
        </div>
      ) : (
        <div
          style={{
            border: '1.5px dashed var(--color-border)',
            borderRadius: 10,
            padding: '40px 20px',
            textAlign: 'center',
            color: 'var(--color-text-muted)',
          }}
        >
          <div style={{ fontSize: 28, marginBottom: 10, opacity: 0.3 }}>✉</div>
          <p style={{ fontSize: 12, margin: 0, lineHeight: 1.6 }}>
            Start typing to see a live preview on {PLATFORM_LABELS[previewPlatform] ?? previewPlatform}.
          </p>
        </div>
      )}
    </div>
  );
}

function LimitBars({
  platforms: previewPlatforms,
  loading: channelsLoading,
  len,
}: {
  platforms: string[];
  loading: boolean;
  len: number;
}) {
  return (
    <div style={{ padding: '14px 20px 20px', borderTop: '1px solid var(--color-border)', flexShrink: 0 }}>
      <p
        style={{
          margin: '0 0 10px',
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: 'var(--color-text-secondary)',
        }}
      >
        Platform limits
      </p>
      {channelsLoading ? (
        <div style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>Loading…</div>
      ) : previewPlatforms.filter((p) => CHAR_LIMITS[p] !== null && CHAR_LIMITS[p] !== undefined).length === 0 ? (
        <p style={{ fontSize: 11, color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.5 }}>
          No character limits apply to your connected platforms (e.g. Email).
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {previewPlatforms
            .filter((p) => CHAR_LIMITS[p] !== null && CHAR_LIMITS[p] !== undefined)
            .map((p) => (
              <LimitRow key={p} platform={p} len={len} />
            ))}
        </div>
      )}
      {previewPlatforms.includes('telegram') && (
        <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', margin: '10px 0 0', lineHeight: 1.5 }}>
          Telegram: a longer message is sent in several parts.
        </p>
      )}
    </div>
  );
}

export function LivePreviewPanel({
  platforms,
  platform,
  onPlatform,
  loading,
  source,
  width,
  onWidth,
  top = 52,
}: {
  platforms: string[];
  platform: string;
  onPlatform: (platform: string) => void;
  loading: boolean;
  source: string;
  width: number;
  onWidth: (width: number) => void;
  top?: number;
}) {
  return (
    <>
      <ResizeHandle width={width} onWidth={onWidth} top={top} />
      <div
        style={{
          width,
          flexShrink: 0,
          position: 'sticky',
          top,
          height: `calc(100vh - ${top}px)`,
          overflowY: 'auto',
          background: 'var(--color-bg)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <PanelHeader platforms={platforms} platform={platform} onPlatform={onPlatform} loading={loading} />
        <PreviewCard source={source} platform={platform} />
        <LimitBars platforms={platforms} loading={loading} len={source.length} />
      </div>
    </>
  );
}
