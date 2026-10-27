'use client';

import { useEffect, useRef, useState } from 'react';

const TITLE = 'Q3 infrastructure update';
const BODY =
  "We've completed the Redis cluster migration. All services are healthy. Performance is up 23%.\n\nPlease confirm receipt.";
const SOURCE = `${TITLE}\n\n${BODY}`;

type Phase = null | 'formatting' | 'fanned' | 'delivering' | 'done';

interface Card {
  id: string;
  name: string;
  bg: string;
  accent: string;
  preview: string;
  side: 'left' | 'right';
  row: 'top' | 'bottom';
}

const CARDS: Card[] = [
  {
    id: 'slack',
    name: 'Slack',
    bg: '#120A14',
    accent: '#ECB22E',
    side: 'left',
    row: 'top',
    preview: '*Q3 infrastructure update*\n\nRedis migration complete. Perf ↑23%.\n\n_Confirm receipt_ →',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    bg: '#061410',
    accent: '#25D366',
    side: 'left',
    row: 'bottom',
    preview: '*Q3 infrastructure update*\nRedis migration complete.\nAll services healthy. Perf ↑23%.\n\n_Confirm receipt_',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    bg: '#020D1A',
    accent: '#30A9DE',
    side: 'right',
    row: 'top',
    preview: '<b>Q3 infrastructure update</b>\n\nRedis migration complete. Perf ↑23%.\n\n<i>Confirm receipt</i>',
  },
  {
    id: 'email',
    name: 'Email',
    bg: '#0D0F14',
    accent: '#60A5FA',
    side: 'right',
    row: 'bottom',
    preview: 'Subject: Q3 infra update\n\nRedis migration complete.\nAll services healthy. Perf ↑23%.\n\n[Confirm Receipt →]',
  },
];

// Container: 820 × 420 (px)
// Composer: left=230, top=30, width=360 → center x=410, height≈165 → center y≈112
// Left cards: left=0, width=200
// Right cards: left=620, width=200
// Top row: top=20, height=175 → center y=107
// Bottom row: top=225, height=175 → center y=312

const CX = 410; // composer center x
const CY = 112; // composer center y

const CARD_CENTER: Record<string, readonly [number, number]> = {
  slack:    [100, 107] as const,
  whatsapp: [100, 312] as const,
  telegram: [720, 107] as const,
  email:    [720, 312] as const,
};

const CARD_LEFT: Record<string, number> = {
  slack: 0, whatsapp: 0, telegram: 620, email: 620,
};
const CARD_TOP: Record<string, number> = {
  slack: 20, whatsapp: 225, telegram: 20, email: 225,
};

function makePath(cx: number, cy: number, tx: number, ty: number): string {
  const mx = (cx + tx) / 2;
  const my = (cy + ty) / 2;
  // slight curve via midpoint nudge
  const nx = ty > cy + 80 ? mx : cx + (tx > cx ? 80 : -80);
  const ny = ty > cy + 80 ? my - 20 : cy;
  return `M ${cx} ${cy} Q ${nx} ${ny} ${tx} ${ty}`;
}

const PATHS: Record<string, string> = {
  slack:    makePath(CX, CY, 100, 107),
  whatsapp: makePath(CX, CY, 100, 312),
  telegram: makePath(CX, CY, 720, 107),
  email:    makePath(CX, CY, 720, 312),
};

const T_TYPE    = 2100;
const T_FORMAT  = 650;
const T_FAN     = 700;
const T_DELIVER = 1350;
const T_CONFIRM = 1100;
const T_HOLD    = 1100;
const T_TOTAL   = T_TYPE + T_FORMAT + T_FAN + T_DELIVER + T_CONFIRM + T_HOLD;

export function HeroAnimation() {
  const [typedLen, setTypedLen] = useState(0);
  const [phase, setPhase] = useState<Phase>(null);
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const motionRefs = useRef(new Map<string, SVGElement>());

  useEffect(() => {
    let dead = false;
    const ts: ReturnType<typeof setTimeout>[] = [];
    let raf = 0;

    function at(fn: () => void, ms: number) {
      ts.push(setTimeout(() => { if (!dead) fn(); }, ms));
    }

    function loop() {
      if (dead) return;
      setTypedLen(0);
      setPhase(null);
      setConfirmed(new Set());

      const t0 = performance.now();
      function tick(now: number) {
        if (dead) return;
        const p = Math.min((now - t0) / T_TYPE, 1);
        const e = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
        setTypedLen(Math.floor(SOURCE.length * e));
        if (p < 1) raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);

      at(() => { cancelAnimationFrame(raf); setTypedLen(SOURCE.length); }, T_TYPE - 40);
      at(() => setPhase('formatting'), T_TYPE);
      at(() => setPhase('fanned'), T_TYPE + T_FORMAT);
      at(() => {
        setPhase('delivering');
        motionRefs.current.forEach(el => (el as SVGAnimationElement).beginElement());
      }, T_TYPE + T_FORMAT + T_FAN);

      const cStart = T_TYPE + T_FORMAT + T_FAN + T_DELIVER * 0.5;
      CARDS.forEach((c, i) => {
        at(() => setConfirmed(prev => new Set([...prev, c.id])), cStart + i * 250);
      });

      at(() => setPhase('done'), T_TYPE + T_FORMAT + T_FAN + T_DELIVER + T_CONFIRM);
      at(loop, T_TOTAL);
    }

    loop();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ts.forEach(clearTimeout);
    };
  }, []);

  const showCards = phase === 'fanned' || phase === 'delivering' || phase === 'done';
  const delivering = phase === 'delivering' || phase === 'done';
  const typedTitle = SOURCE.slice(0, Math.min(typedLen, TITLE.length));
  const typedBody = typedLen > TITLE.length + 2 ? SOURCE.slice(TITLE.length + 2, typedLen) : '';
  const cursorInTitle = typedLen < TITLE.length;
  const cursorInBody = typedLen >= TITLE.length + 2 && typedLen < SOURCE.length;

  return (
    <div
      className="relative mx-auto select-none"
      style={{ width: 820, height: 420 }}
      aria-hidden="true"
    >
      {/* Platform cards */}
      {CARDS.map((card, i) => {
        const left = CARD_LEFT[card.id] ?? 0;
        const top = CARD_TOP[card.id] ?? 0;
        const isConfirmed = confirmed.has(card.id);
        return (
          <div
            key={card.id}
            className="absolute rounded-xl overflow-hidden"
            style={{
              left,
              top,
              width: 200,
              height: 175,
              background: card.bg,
              border: `1px solid ${card.accent}40`,
              boxShadow: showCards ? `0 0 24px ${card.accent}14, 0 4px 16px rgba(0,0,0,0.4)` : 'none',
              opacity: showCards ? 1 : 0,
              transform: showCards
                ? 'translateX(0) translateY(0)'
                : card.side === 'left'
                ? 'translateX(-24px) translateY(0)'
                : 'translateX(24px) translateY(0)',
              transition: `opacity 0.5s ease ${i * 0.08}s, transform 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) ${i * 0.08}s, box-shadow 0.5s ease`,
              zIndex: 5,
            }}
          >
            {/* Card header */}
            <div
              className="flex items-center gap-2 px-3 py-2"
              style={{
                borderBottom: `1px solid ${card.accent}25`,
                background: `${card.accent}14`,
              }}
            >
              <span className="text-xs font-semibold" style={{ color: card.accent }}>
                {card.name}
              </span>
              {isConfirmed && (
                <span
                  className="ml-auto text-xs font-semibold px-1.5 py-0.5 rounded-full"
                  style={{ background: `${card.accent}22`, color: card.accent }}
                >
                  ✓ Sent
                </span>
              )}
              {delivering && !isConfirmed && (
                <span className="ml-auto text-xs text-slate-600">Sending…</span>
              )}
            </div>

            {/* Card preview */}
            <div className="p-3">
              {card.preview.split('\n').map((line, j) => (
                <div
                  key={j}
                  className="font-mono text-xs leading-relaxed"
                  style={{ color: '#8892A0', minHeight: line === '' ? '0.6rem' : undefined }}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* Composer window */}
      <div
        className="absolute rounded-xl overflow-hidden"
        style={{
          left: 230,
          top: 30,
          width: 360,
          background: '#111318',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: '0 0 60px rgba(37,99,235,0.14), 0 24px 48px rgba(0,0,0,0.5)',
          zIndex: 20,
        }}
      >
        {/* Window chrome */}
        <div
          className="flex items-center gap-1.5 px-4 py-2.5"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', background: '#0C0E14' }}
        >
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'rgba(239,68,68,0.5)' }} />
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'rgba(234,179,8,0.5)' }} />
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'rgba(34,197,94,0.5)' }} />
          <span className="ml-3 text-xs text-slate-600 font-medium">New Announcement</span>
        </div>

        {/* Title */}
        <div className="px-4 pt-3 pb-2.5" style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
          <p className="text-xs text-slate-600 mb-1 font-medium uppercase tracking-wide">Title</p>
          <p className="text-sm text-white font-semibold" style={{ minHeight: '1.25rem' }}>
            {typedTitle}
            {cursorInTitle && (
              <span
                className="inline-block w-px ml-0.5 align-middle"
                style={{ height: '1em', background: '#60A5FA', animation: 'blink 1s step-end infinite' }}
              />
            )}
          </p>
        </div>

        {/* Body */}
        <div className="px-4 py-3" style={{ minHeight: 100 }}>
          <p className="text-xs text-slate-600 mb-1 font-medium uppercase tracking-wide">
            Message <span className="normal-case">(Markdown)</span>
          </p>
          <div
            className="text-xs font-mono leading-relaxed whitespace-pre-wrap text-slate-300"
            style={{ minHeight: 70 }}
          >
            {typedBody}
            {cursorInBody && (
              <span
                className="inline-block w-px ml-0.5 align-middle"
                style={{ height: '1em', background: '#60A5FA', animation: 'blink 1s step-end infinite' }}
              />
            )}
          </div>
        </div>

        {/* Action */}
        <div className="px-4 pb-4">
          {phase === 'formatting' ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
              <span
                className="inline-block w-3 h-3 rounded-full border-2"
                style={{
                  borderColor: '#60A5FA',
                  borderTopColor: 'transparent',
                  animation: 'spin 0.7s linear infinite',
                }}
              />
              Formatting for all platforms…
            </div>
          ) : (
            <div
              className="w-full py-2 rounded-lg text-xs font-semibold text-center"
              style={{
                background: showCards
                  ? 'rgba(34,197,94,0.12)'
                  : 'linear-gradient(135deg, #2563EB, #06B6D4)',
                color: showCards ? '#4ADE80' : 'white',
                border: showCards ? '1px solid rgba(74,222,128,0.3)' : 'none',
                opacity: phase === null ? 0.45 : 1,
                transition: 'all 0.4s ease',
              }}
            >
              {showCards ? '✓ Formatted for all channels' : 'Format for all channels →'}
            </div>
          )}
        </div>
      </div>

      {/* SVG: delivery lines + dots */}
      <svg
        width="820"
        height="420"
        className="absolute inset-0 pointer-events-none"
        style={{ zIndex: 15 }}
      >
        {CARDS.map(card => {
          const path = PATHS[card.id] ?? '';
          const center = CARD_CENTER[card.id];
          return (
            <g key={card.id}>
              {/* Dashed line */}
              <path
                d={path}
                fill="none"
                stroke={card.accent}
                strokeWidth="1"
                strokeDasharray="3 6"
                style={{
                  opacity: showCards ? 0.18 : 0,
                  transition: 'opacity 0.6s ease',
                }}
              />
              {/* Glow dot at destination */}
              {center !== undefined && (
                <circle
                  cx={center[0]}
                  cy={center[1]}
                  r="3"
                  fill={card.accent}
                  style={{
                    opacity: confirmed.has(card.id) ? 0.7 : 0,
                    transition: 'opacity 0.3s ease',
                    filter: `drop-shadow(0 0 4px ${card.accent})`,
                  }}
                />
              )}
              {/* Travelling dot */}
              <circle r="3.5" fill={card.accent} opacity={delivering ? 0.9 : 0}>
                <animateMotion
                  ref={el => {
                    if (el) motionRefs.current.set(card.id, el);
                    else motionRefs.current.delete(card.id);
                  }}
                  dur={`${Math.round(T_DELIVER * 0.6)}ms`}
                  begin="indefinite"
                  fill="freeze"
                  path={path}
                />
              </circle>
            </g>
          );
        })}
      </svg>

      <style>{`
        @keyframes blink { 50% { opacity: 0; } }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
