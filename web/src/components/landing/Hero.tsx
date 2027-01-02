import Link from 'next/link';
import type { CSSProperties } from 'react';
import PlatformMark, { PlatformName } from './PlatformMark';

const RINGS: { angle: number; names: PlatformName[] }[] = [
  { angle: 0, names: ['Slack', 'Telegram', 'Discord', 'Mattermost'] },
  { angle: 60, names: ['WhatsApp', 'LINE', 'Microsoft Teams', 'Google Chat'] },
  { angle: 120, names: ['Email', 'Viber', 'Rocket.Chat', 'SMS'] },
];

function Orbit({ names, angle, index }: { names: PlatformName[]; angle: number; index: number }) {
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
                <PlatformMark name={name} size={42} />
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
      <span className="lp-pulse lp-pulse-late" />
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
        <div style={{ flex: '1 1 260px' }}>
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-sora), system-ui, sans-serif',
              fontWeight: 700,
              fontSize: 24,
              lineHeight: 1.2,
            }}
          >
            Your message
          </p>
          <p
            style={{
              margin: '14px 0 0',
              background: 'var(--color-ink-tint)',
              borderRadius: 14,
              padding: '16px 18px',
              lineHeight: 1.5,
              color: 'var(--color-on-ink-muted)',
            }}
          >
            Payout schedule for March is live. Please confirm you have seen it.
          </p>
        </div>
        <Globe />
      </div>
    </section>
  );
}
