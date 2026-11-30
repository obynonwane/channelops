import Link from 'next/link';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';
const INTER = "'Inter', system-ui, sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";

const caps = [
  {
    icon: '🏦',
    title: 'Compliance-grade audit trail',
    desc: 'Every message sent, every acknowledgment received — timestamped, exportable, and per-partner. When a regulator asks who received what notice and when, you have the answer.',
  },
  {
    icon: '✅',
    title: 'Approval before it goes out',
    desc: 'Regulatory notices and policy changes go through your approval workflow before they leave. Multi-approver quorum with OOO routing ensures nothing sends without the right eyes on it.',
  },
  {
    icon: '🔒',
    title: 'Enterprise-grade security',
    desc: 'SAML SSO, SCIM provisioning, MFA enforcement, and BYOK encryption. Built for teams that operate under SOC 2, ISO 27001, or FCA oversight.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Draft the regulatory notice',
    desc: 'Write in plain text. ChannelOps formats it for email, SMS, Slack, and WhatsApp — each platform gets the version that renders correctly.',
  },
  {
    n: 2,
    title: 'Route through your approval workflow',
    desc: 'Compliance lead, legal, and a second reviewer — all must approve before the send button is available. Full audit log of every vote.',
  },
  {
    n: 3,
    title: 'Send and collect confirmations',
    desc: 'Partners receive the notice and confirm receipt. The confirmation timestamp is stored per-partner and exportable for audit purposes.',
  },
];

export default function FintechPage() {
  return (
    <PublicPage>
      <main style={{ background: '#F7F6F3', minHeight: '100vh' }}>
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px 56px', textAlign: 'center' }}>
          <p style={{ fontFamily: INTER, fontSize: 13, color: SUB, marginBottom: 16 }}>
            <Link href="/" style={{ color: ACCENT, textDecoration: 'none' }}>
              ChannelOps
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            <Link href="/solutions" style={{ color: ACCENT, textDecoration: 'none' }}>
              Solutions
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            Fintech &amp; financial services
          </p>
          <h1
            style={{
              fontFamily: FRAUNCES,
              fontSize: 'clamp(32px,4.5vw,52px)',
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: '-0.025em',
              color: INK,
              margin: '0 0 20px',
            }}
          >
            Regulated communications
            <br />
            <em style={{ fontStyle: 'italic', color: ACCENT }}>with a full audit trail.</em>
          </h1>
          <p style={{ fontFamily: INTER, fontSize: 17, color: INK_MED, lineHeight: 1.7, margin: '0 0 32px' }}>
            Policy changes, regulatory notices, compliance deadlines — fintech comms require an approval workflow,
            confirmation tracking, and a timestamped record of who received what. ChannelOps is built for exactly this.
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
              See the compliance features →
            </Link>
            <Link
              href="/features/approvals"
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
              See approval workflow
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
                  fontFamily: FRAUNCES,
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
                fontFamily: FRAUNCES,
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
          <h2 style={{ fontFamily: FRAUNCES, fontSize: 30, fontWeight: 700, color: INK, marginBottom: 14 }}>
            Built for regulated teams.
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, marginBottom: 28 }}>
            Enterprise plan includes SSO, SCIM, and dedicated infra. Book a call to discuss your compliance
            requirements.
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
            Get started →
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
