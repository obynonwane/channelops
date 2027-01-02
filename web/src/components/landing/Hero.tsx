import Link from 'next/link';
import PlatformMark, { PlatformName } from './PlatformMark';

const OUTER: PlatformName[] = ['Slack', 'Telegram', 'Discord', 'WhatsApp', 'Email'];
const INNER: PlatformName[] = ['Mattermost', 'LINE', 'Microsoft Teams'];

function Orbit({ names, ring }: { names: PlatformName[]; ring: 'outer' | 'inner' }) {
  return (
    <div className={`lp-ring lp-ring-${ring}`}>
      {names.map((name, i) => {
        const a = (i / names.length) * 2 * Math.PI - Math.PI / 2;
        return (
          <span
            key={name}
            className="lp-orb"
            style={{ left: `${(50 + 50 * Math.cos(a)).toFixed(2)}%`, top: `${(50 + 50 * Math.sin(a)).toFixed(2)}%` }}
          >
            <span className="lp-orb-face">
              <PlatformMark name={name} size={44} />
            </span>
          </span>
        );
      })}
    </div>
  );
}

function Globe() {
  return (
    <div className="lp-globe" role="img" aria-label={`Sako reaches ${[...OUTER, ...INNER].join(', ')} and more`}>
      <svg className="lp-globe-art" viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="lp-glow" cx="50%" cy="45%" r="60%">
            <stop offset="0" stopColor="#FF5A3C" stopOpacity="0.28" />
            <stop offset="1" stopColor="#FF5A3C" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="98" fill="url(#lp-glow)" />
        <g fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1">
          <circle cx="100" cy="100" r="80" />
          <ellipse cx="100" cy="100" rx="80" ry="28" />
          <ellipse cx="100" cy="100" rx="80" ry="56" />
          <ellipse cx="100" cy="100" rx="28" ry="80" />
          <ellipse cx="100" cy="100" rx="56" ry="80" />
          <line x1="100" y1="20" x2="100" y2="180" />
          <line x1="20" y1="100" x2="180" y2="100" />
        </g>
        <circle cx="100" cy="100" r="6" fill="#FF5A3C" />
      </svg>
      <Orbit names={OUTER} ring="outer" />
      <Orbit names={INNER} ring="inner" />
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
