import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Bold, Italic, Link2, List } from 'lucide-react';
import PlatformMark, { PlatformName } from './PlatformMark';

const RINGS: { angle: number; names: PlatformName[] }[] = [
  { angle: 0, names: ['Slack', 'Telegram', 'Discord', 'Mattermost'] },
  { angle: 60, names: ['WhatsApp', 'LINE', 'Microsoft Teams', 'Google Chat'] },
  { angle: 120, names: ['Email', 'Viber', 'Rocket.Chat', 'SMS'] },
];

function Orbit({ names, angle, index }: { names: PlatformName[]; angle: number; index: number }) {
  const start = index * 4;
  return (
    <div className="lp-plane" style={{ '--phi': `${angle}deg` } as CSSProperties}>
      <div className="lp-ring" style={{ animationDuration: `${52 + index * 8}s` }}>
        {names.map((name, i) => {
          const a = (i / names.length) * 2 * Math.PI + index * 0.5;
          return (
            <span
              key={name}
              className="lp-orb"
              style={{
                left: `${(50 + 50 * Math.cos(a)).toFixed(2)}%`,
                top: `${(50 + 50 * Math.sin(a)).toFixed(2)}%`,
              }}
            >
              <span className="lp-orb-face" style={{ animationDuration: `${52 + index * 8}s` }}>
                <span className="lp-glow" style={{ '--d': `${((start + i) * 0.2).toFixed(1)}s` } as CSSProperties}>
                  <PlatformMark name={name} size={42} />
                </span>
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Globe() {
  const label = RINGS.flatMap((r) => r.names).join(', ');
  return (
    <div className="lp-globe" role="img" aria-label={`Sako reaches ${label}`}>
      <span className="lp-pulse" />
      <svg className="lp-globe-art" viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="lp-glow" cx="50%" cy="42%" r="62%">
            <stop offset="0" stopColor="#FF5A3C" stopOpacity="0.32" />
            <stop offset="1" stopColor="#FF5A3C" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="92" fill="url(#lp-glow)" />
        <g fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1">
          <circle cx="100" cy="100" r="62" />
          <ellipse cx="100" cy="100" rx="62" ry="20" />
          <ellipse cx="100" cy="100" rx="62" ry="42" />
          <ellipse className="lp-meridian" cx="100" cy="100" rx="62" ry="62" />
          <ellipse className="lp-meridian lp-meridian-b" cx="100" cy="100" rx="62" ry="62" />
          <ellipse className="lp-meridian lp-meridian-c" cx="100" cy="100" rx="62" ry="62" />
        </g>
        <circle cx="100" cy="100" r="6" fill="#FF5A3C" />
      </svg>
      {RINGS.map((r, i) => (
        <Orbit key={r.angle} names={r.names} angle={r.angle} index={i} />
      ))}
    </div>
  );
}

function Editor() {
  return (
    <div className="lp-editor">
      <div className="lp-ed-head">
        <span className="lp-ed-title">New announcement</span>
        <span className="lp-ed-to">To: All partners · 12 channels</span>
      </div>
      <div className="lp-ed-tools" aria-hidden="true">
        <Bold size={14} />
        <Italic size={14} />
        <Link2 size={14} />
        <List size={14} />
      </div>
      <div className="lp-ed-body">
        <p className="lp-line">
          <span className="lp-type lp-type-a">Payout schedule for March is live.</span>
          <span className="lp-caret lp-caret-a" aria-hidden="true" />
        </p>
        <p className="lp-line">
          <span className="lp-type lp-type-b">Please confirm you have seen it.</span>
          <span className="lp-caret lp-caret-b" aria-hidden="true" />
        </p>
      </div>
      <div className="lp-ed-foot">
        <span className="lp-ed-hint">Sako formats it for each platform</span>
        <span className="lp-send" aria-hidden="true">
          <span className="lp-send-a">Send to everyone</span>
          <span className="lp-send-b">Sent to 12 channels</span>
        </span>
      </div>
    </div>
  );
}

export default function Hero() {
  return (
    <section
      id="hero"
      className="lp-wrap"
      style={{ paddingTop: 72, display: 'flex', flexDirection: 'column', gap: 28, alignItems: 'flex-start' }}
    >
      <div className="lp-badge">
        <span className="lp-dot" />
        Partner communication platform
      </div>
      <h1 className="lp-h1">
        One message out.
        <br />
        Every response back.
      </h1>
      <p className="lp-sub">
        Write once. Sako sends it to every partner on WhatsApp, Telegram, Slack, Discord, email and more, then shows who
        confirmed.
      </p>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <Link href="/sign-up" className="lp-cta">
          Get started free
        </Link>
        <Link href="/pricing" className="lp-link">
          See pricing
        </Link>
      </div>
      <div className="lp-band" style={{ width: '100%', marginTop: 24 }}>
        <Editor />
        <div className="lp-beam" aria-hidden="true">
          <svg viewBox="0 0 140 460" width="140" height="460">
            <defs>
              <linearGradient id="lp-beam-line" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor="#FF5A3C" stopOpacity="0.05" />
                <stop offset="0.5" stopColor="#FF5A3C" stopOpacity="0.5" />
                <stop offset="1" stopColor="#FF5A3C" stopOpacity="0.05" />
              </linearGradient>
            </defs>
            <g fill="none" stroke="url(#lp-beam-line)" strokeWidth="1.2" strokeDasharray="2 4">
              <path d="M0 230 C 60 230, 90 30, 140 30" />
              <path d="M0 230 C 60 230, 90 110, 140 110" />
              <path d="M0 230 C 60 230, 90 190, 140 190" />
              <path d="M0 230 C 60 230, 90 270, 140 270" />
              <path d="M0 230 C 60 230, 90 350, 140 350" />
              <path d="M0 230 C 60 230, 90 430, 140 430" />
            </g>
          </svg>
          <span className="lp-bit lp-bit-a" />
          <span className="lp-bit lp-bit-b" />
          <span className="lp-bit lp-bit-c" />
          <span className="lp-bit lp-bit-d" />
          <span className="lp-bit lp-bit-e" />
          <span className="lp-bit lp-bit-f" />
        </div>
        <Globe />
      </div>
    </section>
  );
}
