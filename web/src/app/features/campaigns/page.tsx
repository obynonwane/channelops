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
    icon: '📋',
    title: 'Ordered announcement sequences',
    desc: "Define the order, set each announcement's send time, and let Sako run the sequence. A product launch, a compliance deadline, a quarterly cycle — handled end to end.",
  },
  {
    icon: '📈',
    title: 'Campaign-level progress',
    desc: 'See overall delivery and confirmation rates across the entire campaign — not just individual announcements. One view shows you where the campaign stands.',
  },
  {
    icon: '📄',
    title: 'Reusable templates',
    desc: "Save any announcement as a template. Start the next campaign from the last one's structure. Your cadence, refined over time.",
  },
];

export default function CampaignsPage() {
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
            Group your announcements.
            <br />
            <em style={{ fontStyle: 'italic', color: ACCENT }}>Tell a coherent story.</em>
          </h1>
          <p style={{ fontFamily: INTER, fontSize: 17, color: INK_MED, lineHeight: 1.7, margin: '0 0 32px' }}>
            Campaigns let you sequence related announcements together — a product launch, a compliance deadline, a
            quarterly update — and track the full arc as one unit.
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
            Build your first campaign →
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

        {/* Example campaign timeline */}
        <section style={{ background: '#fff', borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}` }}>
          <div style={{ maxWidth: 760, margin: '0 auto', padding: '64px 24px' }}>
            <h2
              style={{
                fontFamily: DISPLAY_FONT,
                fontSize: 28,
                fontWeight: 700,
                color: INK,
                marginBottom: 12,
                textAlign: 'center',
              }}
            >
              An example campaign
            </h2>
            <p style={{ fontFamily: INTER, fontSize: 15, color: SUB, textAlign: 'center', marginBottom: 40 }}>
              A product deprecation notice, run in three stages.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {[
                {
                  label: 'Week 1',
                  title: 'Early notice',
                  desc: 'Announce the deprecation date. Link to migration guide.',
                },
                {
                  label: 'Week 4',
                  title: 'Reminder',
                  desc: "Follow up with partners who haven't confirmed they've seen it.",
                },
                { label: 'Week 7', title: 'Final warning', desc: "Last call for partners who still haven't migrated." },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    gap: 20,
                    alignItems: 'flex-start',
                    paddingBottom: i < 2 ? 28 : 0,
                    borderLeft: i < 2 ? `2px solid ${BORDER}` : 'none',
                    marginLeft: 17,
                  }}
                >
                  <div
                    style={{
                      flexShrink: 0,
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: ACCENT_L,
                      border: `2px solid #fff`,
                      marginLeft: -19,
                      color: ACCENT,
                      fontFamily: INTER,
                      fontSize: 13,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {i + 1}
                  </div>
                  <div style={{ paddingBottom: 8 }}>
                    <span
                      style={{
                        fontFamily: INTER,
                        fontSize: 11,
                        fontWeight: 600,
                        color: ACCENT,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                      }}
                    >
                      {item.label}
                    </span>
                    <h4 style={{ fontFamily: INTER, fontSize: 15, fontWeight: 600, color: INK, margin: '4px 0 4px' }}>
                      {item.title}
                    </h4>
                    <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.6, margin: 0 }}>
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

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
                ['Delivery analytics', '/features/analytics'],
                ['Approvals', '/features/approvals'],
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

        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 30, fontWeight: 700, color: INK, marginBottom: 14 }}>
            Run your next rollout as a campaign.
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, marginBottom: 28 }}>
            Sequence, schedule, and track — all in one place.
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
