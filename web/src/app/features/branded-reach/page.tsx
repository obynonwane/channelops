import Link from 'next/link';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = 'var(--color-brand)';
const ACCENT_L = 'var(--color-brand-light)';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';

const caps = [
  {
    icon: '✍️',
    title: 'Alphanumeric sender ID',
    desc: "SMS messages appear from your brand name — not an unknown number. Supported in 60+ countries. Recipients know it's you before they read a word.",
  },
  {
    icon: '📧',
    title: 'Enhanced email branding',
    desc: 'Custom header logo, brand color accent, and your domain in the From address. Every email looks like it came from your team, not a generic platform.',
  },
  {
    icon: '💬',
    title: 'RCS rich messaging',
    desc: 'Send branded cards, images, and buttons via RCS on supported Android devices. Deliver richer experiences than standard SMS without building a custom app.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Activate the Branded Reach add-on',
    desc: 'Available as an add-on for every customer. Enable it in Settings → Branded Reach. No contract required.',
  },
  {
    n: 2,
    title: 'Configure your sender identity',
    desc: 'Set your alphanumeric sender ID for SMS, upload your logo and brand color for email, and enable RCS for eligible channels.',
  },
  {
    n: 3,
    title: 'All sends use your brand',
    desc: 'Every announcement and reminder sent through Sako now carries your brand identity — automatically, across all connected channels.',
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

export default function BrandedReachPage() {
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
            Add-on · every customer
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
            Your brand on every message.
            <br />
            Not ours.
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
            Branded Reach replaces generic sender identities with your name, logo, and domain across SMS, email, and
            rich messaging. Partners recognize you immediately.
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
              Get started
            </Link>
            <Link
              href="/pricing"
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
              See pricing
            </Link>
          </div>
        </section>

        {/* SMS mock */}
        <section style={{ maxWidth: 380, margin: '0 auto', padding: '0 24px 64px' }}>
          <div
            style={{
              background: '#fff',
              border: `1px solid ${BORDER}`,
              borderRadius: 16,
              padding: '20px 20px 24px',
              boxShadow: '0 4px 24px rgba(15,14,12,0.06)',
            }}
          >
            <p
              style={{
                fontFamily: INTER,
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: SUB,
                margin: '0 0 12px',
                textAlign: 'center',
              }}
            >
              SMS Preview
            </p>
            <div style={{ background: '#F0EEE9', borderRadius: 12, padding: '10px 14px', marginBottom: 8 }}>
              <p style={{ fontFamily: INTER, fontSize: 11, fontWeight: 700, color: ACCENT, margin: '0 0 4px' }}>
                ACMECORP
              </p>
              <p style={{ fontFamily: INTER, fontSize: 13, color: INK, margin: 0, lineHeight: 1.5 }}>
                Important: our API gateway will be in maintenance Saturday 02:00–04:00 UTC. No action required.
                Questions? Reply here.
              </p>
            </div>
            <p style={{ fontFamily: INTER, fontSize: 10, color: SUB, textAlign: 'center', margin: 0 }}>
              Partners see your name, not +15551234567
            </p>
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
            Make every message unmistakably yours.
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 15, color: 'rgba(255,255,255,0.65)', margin: '0 0 28px' }}>
            Available as an add-on for every customer. See pricing for details.
          </p>
          <Link
            href="/pricing"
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
            See pricing
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
