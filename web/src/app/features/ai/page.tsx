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
    icon: '🤖',
    title: 'Autopilot drafting',
    desc: 'Connect Linear, Jira, or any webhook. When a trigger fires — an incident closes, a release ships, a policy changes — Claude drafts the announcement and routes it to your approvers. You stay in control; the AI does the first draft.',
  },
  {
    icon: '💬',
    title: 'Conversational Ask',
    desc: 'Press ⌘K anywhere in the app. Ask "how many partners confirmed last week\'s update?" or "which channels had the most failures this month?" and get a plain-English answer — not a dashboard to navigate.',
  },
  {
    icon: '🔍',
    title: 'Intelligent classification',
    desc: 'Every inbound partner message is classified by urgency and intent — urgent, question, noise, acknowledgement. Operators see what matters first without triaging a firehose.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Connect your trigger sources',
    desc: 'Link Linear, Jira, or set up a webhook. Tell Autopilot which events should trigger an announcement.',
  },
  {
    n: 2,
    title: 'Autopilot drafts and routes',
    desc: 'Claude writes the announcement from the event context and routes it to your approvers. Nothing goes out without a human sign-off.',
  },
  {
    n: 3,
    title: 'Ask anything with ⌘K',
    desc: 'The Ask bar is available everywhere in the app. No reports to run, no exports — just ask.',
  },
];

export default function AIPage() {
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
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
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
            ✦ Powered by Claude
          </div>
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
            An AI that knows
            <br />
            <em style={{ fontStyle: 'italic', color: ACCENT }}>your partner network.</em>
          </h1>
          <p style={{ fontFamily: INTER, fontSize: 17, color: INK_MED, lineHeight: 1.7, margin: '0 0 32px' }}>
            Autopilot drafts announcements from triggers. The Ask bar answers questions about your data in plain
            English. Claude classifies every inbound message so nothing important slips through.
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
              padding: '12px 28px',
              borderRadius: 7,
              textDecoration: 'none',
            }}
          >
            Try AI features →
          </Link>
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

        {/* Ask bar demo */}
        <section style={{ maxWidth: 760, margin: '0 auto', padding: '64px 24px' }}>
          <h2
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 24,
              fontWeight: 700,
              color: INK,
              marginBottom: 24,
              textAlign: 'center',
            }}
          >
            Ask anything about your network
          </h2>
          <div
            style={{
              background: '#fff',
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              overflow: 'hidden',
              boxShadow: '0 4px 24px rgba(15,14,12,0.06)',
            }}
          >
            {[
              {
                q: "How many partners confirmed last week's update?",
                a: '47 of 62 partners confirmed (76%). 15 still pending — mostly on the APAC timezone. Their deadline is Friday.',
              },
              {
                q: 'Which channels failed most in the last 7 days?',
                a: 'WhatsApp had 8 failures, all due to the session window expiring. Your team has 3 templates in draft — submitting one would resolve this.',
              },
            ].map((item, i) => (
              <div key={i} style={{ padding: '20px 24px', borderBottom: i === 0 ? `1px solid ${BORDER}` : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
                  <span
                    style={{
                      fontFamily: INTER,
                      fontSize: 12,
                      fontWeight: 600,
                      color: ACCENT,
                      background: ACCENT_L,
                      padding: '2px 8px',
                      borderRadius: 4,
                      flexShrink: 0,
                    }}
                  >
                    Ask
                  </span>
                  <p style={{ fontFamily: INTER, fontSize: 14, fontWeight: 500, color: INK, margin: 0 }}>{item.q}</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <span
                    style={{
                      fontFamily: INTER,
                      fontSize: 12,
                      fontWeight: 600,
                      color: SUB,
                      background: '#F0EEE9',
                      padding: '2px 8px',
                      borderRadius: 4,
                      flexShrink: 0,
                    }}
                  >
                    AI
                  </span>
                  <p style={{ fontFamily: INTER, fontSize: 14, color: INK_MED, margin: 0, lineHeight: 1.6 }}>
                    {item.a}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section style={{ maxWidth: 720, margin: '0 auto', padding: '0 24px 80px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 30, fontWeight: 700, color: INK, marginBottom: 14 }}>
            Your AI-powered comms team.
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, marginBottom: 28 }}>
            Autopilot. Ask. Classify. All backed by Claude.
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
