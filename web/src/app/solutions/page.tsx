import Link from 'next/link';
import { PublicPage } from '../../components/PublicLayout';

const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = 'var(--color-brand)';
const ACCENT_L = 'var(--color-brand-light)';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';

const useCases = [
  {
    href: '/solutions/partner-launch',
    icon: '🚀',
    title: 'Partner launch',
    desc: 'Send your launch announcement to every partner simultaneously, track confirmations, and follow up with reminders automatically.',
  },
  {
    href: '/solutions/service-change',
    icon: '⚡',
    title: 'Service change',
    desc: 'Downtime, deprecations, breaking changes — reach every integration partner on the platform they use, with confirmation you can track.',
  },
  {
    href: '/solutions/upgrade-deadline',
    icon: '⏳',
    title: 'Upgrade deadlines',
    desc: 'Automated reminders until the deadline. See who confirmed and who still needs follow-up without any manual chasing.',
  },
  {
    href: '/solutions/partner-questions',
    icon: '💬',
    title: 'Partner questions',
    desc: 'Inbound messages from all channels in one inbox. Claude classifies urgency. Reply from one place, delivered back to their platform.',
  },
];

const verticals = [
  {
    href: '/solutions/saas',
    icon: '🔗',
    title: 'SaaS & developer platforms',
    desc: 'API change management, deprecation timelines, integration partner sync — with confirmation before you flip the switch.',
  },
  {
    href: '/solutions/open-source',
    icon: '💻',
    title: 'Open-source ecosystems',
    desc: 'Release notices, security advisories, breaking changes — one send reaches Discord, Slack, GitHub, and mailing lists.',
  },
  {
    href: '/solutions/fintech',
    icon: '🏦',
    title: 'Fintech & financial services',
    desc: 'Regulatory notices with approval workflow, multi-approver quorum, and a full audit trail for every confirmation.',
  },
  {
    href: '/solutions/community',
    icon: '🌐',
    title: 'Community builders',
    desc: 'Announce events and updates across Discord, Telegram, WhatsApp, and Slack simultaneously — tracked per channel.',
  },
  {
    href: '/solutions/real-estate',
    icon: '🏠',
    title: 'Real estate networks',
    desc: 'Listing updates, compliance deadlines, and open house reminders across WhatsApp, SMS, and email — per-agent confirmation tracking.',
  },
];

function SolutionCard({ href, icon, title, desc }: { href: string; icon: string; title: string; desc: string }) {
  return (
    <Link
      href={href}
      style={{
        display: 'block',
        background: '#fff',
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        padding: 28,
        textDecoration: 'none',
        transition: 'border-color 0.15s',
      }}
    >
      <div style={{ fontSize: 28, marginBottom: 14 }}>{icon}</div>
      <h3
        style={{
          fontFamily: DISPLAY_FONT,
          fontSize: 18,
          fontWeight: 700,
          color: INK,
          margin: '0 0 8px',
          lineHeight: 1.2,
        }}
      >
        {title}
      </h3>
      <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.65, margin: '0 0 16px' }}>{desc}</p>
      <span style={{ fontFamily: INTER, fontSize: 13, color: ACCENT, fontWeight: 600 }}>Learn more →</span>
    </Link>
  );
}

export default function SolutionsPage() {
  return (
    <PublicPage>
      <main style={{ background: '#F7F6F3', minHeight: '100vh' }}>
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px 56px', textAlign: 'center' }}>
          <p style={{ fontFamily: INTER, fontSize: 13, color: SUB, marginBottom: 16 }}>
            <Link href="/" style={{ color: ACCENT, textDecoration: 'none' }}>
              Sako
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            Solutions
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
            How teams use
            <br />
            <em style={{ fontStyle: 'italic', color: ACCENT }}>Sako.</em>
          </h1>
          <p style={{ fontFamily: INTER, fontSize: 17, color: INK_MED, lineHeight: 1.7, margin: '0 0 32px' }}>
            Whether you manage integration partners, run an open-source ecosystem, or coordinate a network of agents and
            brokers — Sako is the communication layer that reaches everyone, tracks every response, and keeps the
            record.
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
            Get started free →
          </Link>
        </section>

        <section style={{ maxWidth: 1060, margin: '0 auto', padding: '0 24px 72px' }}>
          <div style={{ marginBottom: 12 }}>
            <span
              style={{
                display: 'inline-block',
                background: ACCENT_L,
                color: ACCENT,
                fontFamily: INTER,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                padding: '4px 12px',
                borderRadius: 20,
                marginBottom: 20,
              }}
            >
              What you need to do
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 20 }}>
            {useCases.map((c) => (
              <SolutionCard key={c.href} {...c} />
            ))}
          </div>
        </section>

        <section style={{ maxWidth: 1060, margin: '0 auto', padding: '0 24px 80px' }}>
          <div style={{ marginBottom: 12 }}>
            <span
              style={{
                display: 'inline-block',
                background: ACCENT_L,
                color: ACCENT,
                fontFamily: INTER,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                padding: '4px 12px',
                borderRadius: 20,
                marginBottom: 20,
              }}
            >
              Who you work with
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 20 }}>
            {verticals.map((v) => (
              <SolutionCard key={v.href} {...v} />
            ))}
          </div>
        </section>

        <section style={{ background: '#fff', borderTop: `1px solid ${BORDER}` }}>
          <div style={{ maxWidth: 720, margin: '0 auto', padding: '72px 24px', textAlign: 'center' }}>
            <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 30, fontWeight: 700, color: INK, marginBottom: 14 }}>
              Not sure where to start?
            </h2>
            <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, marginBottom: 28 }}>
              Connect your first channel in under 3 minutes. See your network in one place immediately.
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
                  padding: '13px 32px',
                  borderRadius: 7,
                  textDecoration: 'none',
                }}
              >
                Start for free →
              </Link>
              <Link
                href="/pricing"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  background: 'transparent',
                  color: INK,
                  fontFamily: INTER,
                  fontSize: 15,
                  fontWeight: 500,
                  padding: '13px 24px',
                  borderRadius: 7,
                  textDecoration: 'none',
                  border: `1px solid ${BORDER}`,
                }}
              >
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </main>
    </PublicPage>
  );
}
