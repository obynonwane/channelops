import Link from 'next/link';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = 'var(--color-brand)';
const ACCENT_L = 'var(--color-brand-light)';
const SUCCESS = '#15803D';
const SUCCESS_L = '#DCFCE7';
const WARNING = '#B45309';
const WARNING_L = '#FEF3C7';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';

const caps = [
  {
    icon: '🌐',
    title: 'Continuous endpoint polling',
    desc: 'Configure any HTTP endpoint to be polled on a schedule. Sako checks availability, response time, and status codes — and routes failures to the channels where your partners will act.',
  },
  {
    icon: '🚨',
    title: 'Smart alerting',
    desc: 'Failures are announced to the right partner channel automatically. No manual incident broadcast — the system detects the issue, drafts the update, and sends it.',
  },
  {
    icon: '📈',
    title: 'Uptime history & trends',
    desc: 'See rolling uptime percentages, average response latency, and failure frequency per endpoint. Share the status URL with partners so they can self-serve the current picture.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Register your endpoints',
    desc: 'Add any URL you want monitored. Set the check interval, expected status codes, and timeout threshold.',
  },
  {
    n: 2,
    title: 'Map failures to channels',
    desc: 'Choose which partner channels should be notified when an endpoint fails — and which approvers to loop in before the alert goes out.',
  },
  {
    n: 3,
    title: 'Partners stay informed automatically',
    desc: 'When something breaks, Sako sends the alert on the right platform in the right format. No manual broadcast needed.',
  },
];

function CapCard({ icon, title, desc }: { icon: string; title: string; desc: string }) {
  return (
    <div
      style={{
        background: '#fff',
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        padding: '24px 22px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <span style={{ fontSize: 26 }}>{icon}</span>
      <p style={{ fontFamily: INTER, fontSize: 15, fontWeight: 600, color: INK, margin: 0 }}>{title}</p>
      <p style={{ fontFamily: INTER, fontSize: 13.5, color: SUB, lineHeight: 1.6, margin: 0 }}>{desc}</p>
    </div>
  );
}

function StatusRow({ label, status, ms }: { label: string; status: 'up' | 'down' | 'warn'; ms: number }) {
  const cfg = {
    up: { dot: SUCCESS, bg: SUCCESS_L, text: SUCCESS, label: 'Operational' },
    down: { dot: ACCENT, bg: ACCENT_L, text: ACCENT, label: 'Incident' },
    warn: { dot: WARNING, bg: WARNING_L, text: WARNING, label: 'Degraded' },
  }[status];
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 14px',
        background: '#fff',
        border: `1px solid ${BORDER}`,
        borderRadius: 8,
      }}
    >
      <div style={{ width: 8, height: 8, borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
      <span style={{ fontFamily: INTER, fontSize: 13, color: INK, flex: 1 }}>{label}</span>
      <span
        style={{
          fontFamily: INTER,
          fontSize: 11,
          background: cfg.bg,
          color: cfg.text,
          padding: '2px 8px',
          borderRadius: 99,
          fontWeight: 600,
        }}
      >
        {cfg.label}
      </span>
      <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>{ms}ms</span>
    </div>
  );
}

export default function ApiPage() {
  return (
    <PublicPage>
      <main style={{ background: '#F7F6F3', minHeight: '100vh' }}>
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px 56px', textAlign: 'center' }}>
          <p style={{ fontFamily: INTER, fontSize: 13, color: SUB, marginBottom: 16 }}>
            <Link href="/" style={{ color: ACCENT, textDecoration: 'none' }}>
              Sako
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            Features
          </p>
          <div
            style={{
              display: 'inline-block',
              background: ACCENT_L,
              color: ACCENT,
              fontFamily: INTER,
              fontSize: 12,
              fontWeight: 600,
              padding: '4px 12px',
              borderRadius: 99,
              marginBottom: 20,
            }}
          >
            API Health Checks
          </div>
          <h1
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 'clamp(32px,5vw,52px)',
              fontWeight: 700,
              color: INK,
              lineHeight: 1.1,
              margin: '0 0 20px',
              letterSpacing: '-0.02em',
            }}
          >
            Know when partner APIs break.
            <br />
            Before they notice.
          </h1>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 16,
              color: SUB,
              lineHeight: 1.7,
              margin: '0 0 32px',
              maxWidth: 560,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            Monitor any partner-facing endpoint on a schedule. Route failures to the right channels automatically.
            Partners stay informed without a single manual broadcast.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link
              href="/sign-up"
              style={{
                background: ACCENT,
                color: '#fff',
                fontFamily: INTER,
                fontSize: 14,
                fontWeight: 600,
                padding: '12px 26px',
                borderRadius: 6,
                textDecoration: 'none',
              }}
            >
              Get started free
            </Link>
            <Link
              href="/#how-it-works"
              style={{
                background: '#fff',
                color: INK,
                fontFamily: INTER,
                fontSize: 14,
                fontWeight: 500,
                padding: '12px 26px',
                borderRadius: 6,
                textDecoration: 'none',
                border: `1px solid ${BORDER}`,
              }}
            >
              See how it works
            </Link>
          </div>
        </section>

        {/* Mock status panel */}
        <section style={{ maxWidth: 640, margin: '0 auto', padding: '0 24px 64px' }}>
          <div
            style={{
              background: '#fff',
              border: `1px solid ${BORDER}`,
              borderRadius: 12,
              padding: 20,
              boxShadow: '0 4px 24px rgba(15,14,12,0.06)',
            }}
          >
            <p
              style={{
                fontFamily: INTER,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: SUB,
                margin: '0 0 12px',
              }}
            >
              Partner API Status
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <StatusRow label="Production API (acme-corp.com/v2)" status="up" ms={142} />
              <StatusRow label="Staging webhook (beta.partnerhub.io)" status="warn" ms={890} />
              <StatusRow label="Data feed (legacyapi.oldco.net/feed)" status="down" ms={0} />
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px 80px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16 }}>
            {caps.map((c) => (
              <CapCard key={c.title} {...c} />
            ))}
          </div>
        </section>

        {/* How it works */}
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '0 24px 80px' }}>
          <h2
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 28,
              fontWeight: 700,
              color: INK,
              textAlign: 'center',
              margin: '0 0 40px',
            }}
          >
            How it works
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {steps.map((s, i) => (
              <div
                key={s.n}
                style={{ display: 'flex', gap: 20, paddingBottom: i < steps.length - 1 ? 32 : 0, position: 'relative' }}
              >
                {i < steps.length - 1 && (
                  <div style={{ position: 'absolute', left: 16, top: 36, bottom: 0, width: 2, background: BORDER }} />
                )}
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: ACCENT_L,
                    border: `2px solid ${ACCENT}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    zIndex: 1,
                  }}
                >
                  <span style={{ fontFamily: INTER, fontSize: 13, fontWeight: 700, color: ACCENT }}>{s.n}</span>
                </div>
                <div style={{ paddingTop: 5 }}>
                  <p style={{ fontFamily: INTER, fontSize: 15, fontWeight: 600, color: INK, margin: '0 0 6px' }}>
                    {s.title}
                  </p>
                  <p style={{ fontFamily: INTER, fontSize: 13.5, color: SUB, lineHeight: 1.6, margin: 0 }}>{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section style={{ background: INK, padding: '60px 24px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 28, fontWeight: 700, color: '#fff', margin: '0 0 12px' }}>
            Stop discovering outages from partner Slack messages.
          </h2>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 15,
              color: 'rgba(255,255,255,0.65)',
              margin: '0 0 28px',
              maxWidth: 480,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            Set up monitoring in minutes. No infrastructure to manage.
          </p>
          <Link
            href="/sign-up"
            style={{
              background: '#fff',
              color: INK,
              fontFamily: INTER,
              fontSize: 14,
              fontWeight: 600,
              padding: '13px 30px',
              borderRadius: 6,
              textDecoration: 'none',
            }}
          >
            Start monitoring free
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
