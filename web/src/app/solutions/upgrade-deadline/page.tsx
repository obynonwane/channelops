import Link from 'next/link';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = 'var(--color-brand)';
const ACCENT_L = 'var(--color-brand-light)';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';

const caps = [
  {
    icon: '📊',
    title: 'Per-partner deadline tracking',
    desc: 'See exactly who has confirmed and who still needs to act. Not a spreadsheet — live, per-channel, updated as each partner responds.',
  },
  {
    icon: '🔔',
    title: 'Automatic reminders',
    desc: 'Set the interval and the cutoff. Sako follows up with non-responders until they confirm or the deadline passes — no manual chasing.',
  },
  {
    icon: '🚨',
    title: 'Escalation in the right direction',
    desc: 'After N follow-ups with no response, surface those partners to your team for manual outreach before the deadline hits.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Create a Reminder',
    desc: 'Set your deadline date, follow-up interval, and the message partners will receive. Takes under two minutes.',
  },
  {
    n: 2,
    title: 'Partners receive it on their platform',
    desc: 'The initial notice goes out immediately. Reminders follow at your chosen interval — Slack, email, WhatsApp, wherever they are.',
  },
  {
    n: 3,
    title: 'Watch the confirmation count rise',
    desc: 'Your dashboard shows live progress. Done list grows, pending list shrinks. Non-responders are flagged for escalation.',
  },
];

export default function UpgradeDeadlinePage() {
  return (
    <PublicPage>
      <main style={{ background: '#F7F6F3', minHeight: '100vh' }}>
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px 56px', textAlign: 'center' }}>
          <p style={{ fontFamily: INTER, fontSize: 13, color: SUB, marginBottom: 16 }}>
            <Link href="/" style={{ color: ACCENT, textDecoration: 'none' }}>
              Sako
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            <Link href="/solutions" style={{ color: ACCENT, textDecoration: 'none' }}>
              Solutions
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            Upgrade deadlines
          </p>
          <h1
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 'clamp(32px,4.5vw,52px)',
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: '-0.025em',
              color: INK,
              margin: '0 0 20px',
            }}
          >
            No partner misses a deadline
            <br />
            <em style={{ fontStyle: 'italic', color: ACCENT }}>on your watch.</em>
          </h1>
          <p style={{ fontFamily: INTER, fontSize: 17, color: INK_MED, lineHeight: 1.7, margin: '0 0 32px' }}>
            API versions sunsetting, compliance requirements, contract deadlines. Some partners respond immediately.
            Others need three follow-ups. Sako tracks who's done and keeps nudging those who aren't — automatically,
            until the deadline.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link
              href="/sign-up"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: ACCENT,
                color: '#fff',
                fontFamily: INTER,
                fontSize: 15,
                fontWeight: 600,
                padding: '12px 28px',
                borderRadius: 7,
                textDecoration: 'none',
              }}
            >
              Manage your next deadline →
            </Link>
            <Link
              href="/features/analytics"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: '#fff',
                color: INK,
                fontFamily: INTER,
                fontSize: 15,
                fontWeight: 500,
                padding: '12px 24px',
                borderRadius: 7,
                textDecoration: 'none',
                border: `1px solid ${BORDER}`,
              }}
            >
              See confirmation tracking
            </Link>
          </div>
        </section>

        <section
          style={{
            maxWidth: 1060,
            margin: '0 auto',
            padding: '0 24px 80px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))',
            gap: 20,
          }}
        >
          {caps.map((c) => (
            <div
              key={c.title}
              style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 10, padding: 28 }}
            >
              <div style={{ fontSize: 28, marginBottom: 14 }}>{c.icon}</div>
              <h3
                style={{
                  fontFamily: DISPLAY_FONT,
                  fontSize: 19,
                  fontWeight: 700,
                  color: INK,
                  margin: '0 0 10px',
                  lineHeight: 1.2,
                }}
              >
                {c.title}
              </h3>
              <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.65, margin: 0 }}>{c.desc}</p>
            </div>
          ))}
        </section>

        <section style={{ background: '#fff', borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}` }}>
          <div style={{ maxWidth: 760, margin: '0 auto', padding: '64px 24px' }}>
            <h2
              style={{
                fontFamily: DISPLAY_FONT,
                fontSize: 28,
                fontWeight: 700,
                color: INK,
                marginBottom: 48,
                textAlign: 'center',
              }}
            >
              How it works
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
              {steps.map((s) => (
                <div key={s.n} style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
                  <div
                    style={{
                      flexShrink: 0,
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: ACCENT_L,
                      color: ACCENT,
                      fontFamily: INTER,
                      fontSize: 15,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {s.n}
                  </div>
                  <div>
                    <h4 style={{ fontFamily: INTER, fontSize: 15, fontWeight: 600, color: INK, margin: '0 0 6px' }}>
                      {s.title}
                    </h4>
                    <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.6, margin: 0 }}>{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 30, fontWeight: 700, color: INK, marginBottom: 14 }}>
            Hit every deadline. Every time.
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, marginBottom: 28 }}>
            Set up your first reminder in under 2 minutes. No credit card required.
          </p>
          <Link
            href="/sign-up"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: ACCENT,
              color: '#fff',
              fontFamily: INTER,
              fontSize: 15,
              fontWeight: 600,
              padding: '13px 32px',
              borderRadius: 7,
              textDecoration: 'none',
            }}
          >
            Start for free →
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
