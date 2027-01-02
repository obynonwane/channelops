import Link from 'next/link';
import StatusDot from '../StatusDot';
import PlatformMark from './PlatformMark';

const CHIPS = [
  { name: 'Slack', kind: 'waiting', label: 'Waiting' },
  { name: 'Telegram', kind: 'read', label: 'Read' },
  { name: 'Discord', kind: 'delivered', label: 'Delivered' },
  { name: 'Mattermost', kind: 'sent', label: 'Sent' },
  { name: 'LINE', kind: 'read', label: 'Read' },
  { name: 'Microsoft Teams', kind: 'delivered', label: 'Delivered' },
  { name: 'WhatsApp', kind: 'read', label: 'Read' },
  { name: 'Email', kind: 'sent', label: 'Sent' },
] as const;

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
        <div className="lp-track" aria-hidden="true">
          <span className="lp-signal" />
        </div>
        <div style={{ flex: '1 1 300px', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {CHIPS.map((c) => (
            <div key={c.name} className="lp-chip">
              <span className="lp-chip-name">
                <PlatformMark name={c.name} />
                {c.name}
              </span>
              <StatusDot kind={c.kind} label={c.label} onDark />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
