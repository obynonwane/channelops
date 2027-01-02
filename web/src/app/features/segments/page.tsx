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
    icon: '🎯',
    title: 'Rule-based segments',
    desc: 'Combine any number of conditions: tier = Gold AND region = EMEA AND status = active. The segment updates automatically as partner data changes — no manual list maintenance.',
  },
  {
    icon: '🏷️',
    title: 'Custom partner fields',
    desc: 'Add any field to your partner records — tier, renewal date, product line, account manager. Use them as segment rules or as variables in your message with {{tier}}, {{accountManager}}.',
  },
  {
    icon: '📊',
    title: 'Live preview count',
    desc: 'Before you save a segment, see exactly how many partners match the current rules. No surprises when you send. Refine the conditions until the count looks right.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Define custom fields',
    desc: 'Go to Settings → Custom Fields and add whatever attributes matter to your business — tier, region, product, contract end date, anything.',
  },
  {
    n: 2,
    title: 'Build your segment',
    desc: 'Combine AND conditions using your custom fields. See the live partner count update as you add rules.',
  },
  {
    n: 3,
    title: 'Target the segment',
    desc: 'When creating an announcement, select your saved segment as the recipient group. Only matching partners receive the message.',
  },
];

export default function SegmentsPage() {
  return (
    <PublicPage>
      <main style={{ background: '#F7F6F3', minHeight: '100vh' }}>
        {/* Hero */}
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px 56px', textAlign: 'center' }}>
          <p style={{ fontFamily: INTER, fontSize: 13, color: SUB, marginBottom: 16 }}>
            <Link href="/" style={{ color: ACCENT, textDecoration: 'none' }}>
              Sako
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            Features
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
            Send to exactly
            <br />
            <em style={{ fontStyle: 'italic', color: ACCENT }}>the right partners.</em>
          </h1>
          <p style={{ fontFamily: INTER, fontSize: 17, color: INK_MED, lineHeight: 1.7, margin: '0 0 32px' }}>
            Segments let you filter your partner list by any combination of custom fields — tier, region, product,
            status — and save that group for repeated use. Announcements go to the segment, not the whole network.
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
              Build your first segment →
            </Link>
            <Link
              href="/pricing"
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
              See pricing
            </Link>
          </div>
        </section>

        {/* Capabilities */}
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

        {/* How it works */}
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

        {/* Related features */}
        <section style={{ maxWidth: 1060, margin: '0 auto', padding: '64px 24px 0' }}>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: SUB,
              marginBottom: 20,
            }}
          >
            Related features
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {(
              [
                ['Announcements', '/features/announcements'],
                ['Campaigns', '/features/campaigns'],
                ['Partners', '/features/partners'],
              ] as [string, string][]
            ).map(([l, h]: [string, string]) => (
              <Link
                key={l}
                href={h}
                style={{
                  fontFamily: INTER,
                  fontSize: 13,
                  fontWeight: 500,
                  color: INK_MED,
                  textDecoration: 'none',
                  padding: '8px 16px',
                  border: `1px solid ${BORDER}`,
                  borderRadius: 6,
                  background: '#fff',
                }}
              >
                {l} →
              </Link>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 30, fontWeight: 700, color: INK, marginBottom: 14 }}>
            Ready to get started?
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, marginBottom: 28 }}>
            Create your first segment in minutes. No credit card required.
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
