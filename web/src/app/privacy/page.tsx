import { PublicPage } from '../../components/PublicLayout';
import { SUPPORT_EMAIL } from '@/lib/support-email';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const SURF2 = '#F7F6F3';
const ACCENT = 'var(--color-brand)';
const ACCENT_L = 'var(--color-brand-light)';

const SECTIONS = [
  {
    id: 'information-we-collect',
    title: 'Information we collect',
    body: `We collect information you provide directly — such as your name, email address, and organisation details when you create an account or invite team members. We also collect usage data (pages visited, features used, API calls made) to operate and improve the service. When you connect messaging platforms (Slack, Telegram, Discord, WhatsApp, etc.), we store the OAuth tokens and channel identifiers needed to deliver your messages. We do not read or index the content of messages beyond what is necessary to format and deliver them.`,
  },
  {
    id: 'how-we-use-information',
    title: 'How we use your information',
    body: `We use your information to provide, maintain, and improve Sako — to authenticate you, deliver announcements and reminders to your configured channels, send transactional emails (invites, password resets, delivery reports), and respond to support requests. We do not sell your data to third parties. We do not use your message content to train AI models.`,
  },
  {
    id: 'message-content',
    title: 'Message content',
    body: `The messages you compose and send through Sako are yours. We process them only to format and deliver them to your connected channels. Formatted variants are stored so you can review delivery history. You can delete an announcement at any time, which removes the source text and all variants from our database. Message content is never shared with third parties except the messaging platforms you have explicitly connected.`,
  },
  {
    id: 'data-storage',
    title: 'Data storage and security',
    body: `All data is stored in PostgreSQL hosted on your chosen cloud region. We use TLS for all data in transit. Database credentials and API keys are stored encrypted at rest. Access to production databases is restricted to essential infrastructure and audited. We retain delivery logs for 90 days by default. You can request earlier deletion at any time.`,
  },
  {
    id: 'third-party-services',
    title: 'Third-party services',
    body: `Sako integrates with third-party messaging platforms at your direction. Each integration is governed by that platform's own privacy policy. We also use Stripe for billing (payment data is handled entirely by Stripe and never stored on our servers), Resend for transactional email, and Cloudflare for infrastructure. We do not share your personal data with these providers beyond what is necessary to provide the service.`,
  },
  {
    id: 'cookies',
    title: 'Cookies and tracking',
    body: `We use a single session cookie to keep you signed in. We do not use third-party advertising cookies or tracking pixels. If you use SSO, your identity provider may set its own cookies governed by its privacy policy.`,
  },
  {
    id: 'your-rights',
    title: 'Your rights',
    body: `You may access, correct, or delete your personal data at any time by visiting your account settings or contacting us at ${SUPPORT_EMAIL}. If you are located in the European Economic Area, you have additional rights under GDPR including the right to data portability and to lodge a complaint with a supervisory authority. We will respond to all requests within 30 days.`,
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: `We may update this policy from time to time. We will notify you of material changes by email or by a prominent notice in the dashboard at least 14 days before the change takes effect. Continued use of the service after the effective date constitutes acceptance of the updated policy.`,
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: `Questions about this privacy policy? Contact us at ${SUPPORT_EMAIL} and we will respond within 30 days. Sako is operated by Sako, Inc.`,
  },
];

export default function PrivacyPage() {
  return (
    <PublicPage>
      {/* ── Hero ── */}
      <div style={{ borderBottom: `1px solid ${BORDER}`, padding: '56px 60px 40px', background: SURF }}>
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 20,
          }}
        >
          <div>
            <p
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: ACCENT,
                marginBottom: 12,
              }}
            >
              Legal
            </p>
            <h1
              style={{
                fontSize: 40,
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: INK,
                margin: '0 0 10px',
                lineHeight: 1.1,
              }}
            >
              Privacy policy
            </h1>
            <p style={{ fontSize: 14, color: DIS, margin: 0 }}>Last updated: October 2026</p>
          </div>
          <div
            style={{
              background: ACCENT_L,
              border: `1px solid rgba(var(--color-brand-rgb), 0.2)`,
              borderRadius: 8,
              padding: '12px 20px',
              fontSize: 13,
              color: MED,
              maxWidth: 300,
              lineHeight: 1.5,
            }}
          >
            <strong style={{ color: INK }}>Short version:</strong> We collect only what we need, we never sell your
            data, and your messages belong to you.
          </div>
        </div>
      </div>

      {/* ── Two-column layout ── */}
      <div
        style={{
          maxWidth: 1200,
          margin: '0 auto',
          padding: '56px 60px 80px',
          display: 'flex',
          gap: 64,
          alignItems: 'flex-start',
        }}
      >
        {/* Sidebar TOC */}
        <nav style={{ flex: '0 0 220px', position: 'sticky', top: 80 }}>
          <p
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: DIS,
              margin: '0 0 14px',
            }}
          >
            On this page
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                style={{
                  fontSize: 13,
                  color: SUB,
                  textDecoration: 'none',
                  padding: '5px 10px',
                  borderRadius: 5,
                  lineHeight: 1.4,
                  display: 'block',
                }}
              >
                {s.title}
              </a>
            ))}
          </div>
          <div
            style={{ marginTop: 32, background: SURF, border: `1px solid ${BORDER}`, borderRadius: 8, padding: '16px' }}
          >
            <p style={{ fontSize: 13, fontWeight: 600, color: INK, margin: '0 0 6px' }}>Questions?</p>
            <p style={{ fontSize: 12, color: SUB, margin: '0 0 10px', lineHeight: 1.5 }}>We reply within 30 days.</p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              style={{ fontSize: 13, fontWeight: 600, color: ACCENT, textDecoration: 'none' }}
            >
              {SUPPORT_EMAIL} →
            </a>
          </div>
        </nav>

        {/* Content */}
        <div style={{ flex: 1, maxWidth: 680 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 48 }}>
            {SECTIONS.map((section) => (
              <div id={section.id} key={section.id}>
                <h2
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: INK,
                    letterSpacing: '-0.02em',
                    margin: '0 0 14px',
                    paddingBottom: 14,
                    borderBottom: `1px solid ${BORDER}`,
                  }}
                >
                  {section.title}
                </h2>
                <p style={{ fontSize: 15, color: MED, lineHeight: 1.8, margin: 0 }}>{section.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PublicPage>
  );
}
