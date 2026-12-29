import { PublicPage } from '../../components/PublicLayout';
import { SUPPORT_EMAIL } from '@/lib/support-email';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';

const SECTIONS = [
  {
    id: 'acceptance',
    title: 'Acceptance of terms',
    body: `By accessing or using ChannelOps ("the Service"), you agree to be bound by these Terms of Service. If you are using the Service on behalf of an organisation, you represent that you have authority to bind that organisation. If you do not agree to these Terms, do not use the Service.`,
  },
  {
    id: 'description',
    title: 'Description of service',
    body: `ChannelOps is a multi-channel communication platform that allows teams to compose, format, and deliver messages to external stakeholders across connected messaging platforms including Slack, Telegram, Discord, WhatsApp, Microsoft Teams, and others. The Service also provides reminder scheduling, delivery tracking, and confirmation management.`,
  },
  {
    id: 'accounts',
    title: 'Accounts and workspaces',
    body: `You must provide accurate information when creating an account. You are responsible for maintaining the security of your credentials and for all activity under your account. Notify us immediately at ${SUPPORT_EMAIL} if you suspect unauthorised access. We may suspend accounts used in violation of these Terms.`,
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    body: `You may use the Service only for lawful purposes. You must not use it to send unsolicited bulk messages (spam), harass or harm any person, distribute malware or phishing content, impersonate any person or organisation, or violate any applicable law. You are solely responsible for the content of messages you send. ChannelOps does not review message content before delivery.`,
  },
  {
    id: 'connected-platforms',
    title: 'Connected platforms',
    body: `When you connect a third-party messaging platform, you authorise ChannelOps to send messages on your behalf. You remain responsible for compliance with each platform's own terms and policies. ChannelOps is not liable for changes to third-party APIs, rate limits, or policy restrictions that affect message delivery.`,
  },
  {
    id: 'billing',
    title: 'Subscription and billing',
    body: `Paid subscriptions are billed in advance on a monthly or annual cycle. All fees are non-refundable except where required by law. We may change pricing with 30 days' notice. If you exceed your plan's seat or channel limits, you must upgrade or reduce usage within 14 days. Failure to pay results in account suspension after a 7-day grace period.`,
  },
  {
    id: 'data-privacy',
    title: 'Data and privacy',
    body: `Your use of the Service is governed by our Privacy Policy. You retain ownership of all message content and data you submit. You grant ChannelOps a limited licence to process and store that content solely to provide the Service.`,
  },
  {
    id: 'ip',
    title: 'Intellectual property',
    body: `ChannelOps and its licensors own all rights in the Service, including the software, design, and documentation. These Terms do not grant you any right to use our trademarks, logos, or trade names. You may not copy, modify, reverse engineer, or create derivative works of the Service.`,
  },
  {
    id: 'warranty',
    title: 'Warranty disclaimer',
    body: `THE SERVICE IS PROVIDED "AS IS" WITHOUT WARRANTY OF ANY KIND. TO THE FULLEST EXTENT PERMITTED BY LAW, CHANNELOPS DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED OR ERROR-FREE.`,
  },
  {
    id: 'liability',
    title: 'Limitation of liability',
    body: `TO THE FULLEST EXTENT PERMITTED BY LAW, CHANNELOPS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES. OUR TOTAL LIABILITY FOR ANY CLAIM SHALL NOT EXCEED THE FEES YOU PAID IN THE 12 MONTHS PRECEDING THE CLAIM.`,
  },
  {
    id: 'termination',
    title: 'Termination',
    body: `You may cancel your subscription at any time from billing settings. Cancellation takes effect at the end of the current billing period. We may suspend or terminate your account immediately for a Terms violation. Upon termination, your data is retained for 30 days before permanent deletion — you may export it during that window.`,
  },
  {
    id: 'changes',
    title: 'Changes to terms',
    body: `We may update these Terms from time to time. We will notify you of material changes by email or dashboard notice at least 14 days before they take effect. Continued use of the Service constitutes acceptance of the updated Terms.`,
  },
  {
    id: 'governing-law',
    title: 'Governing law',
    body: `These Terms are governed by the laws of the State of Delaware, United States. Any disputes will be resolved in the state or federal courts located in Delaware.`,
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: `Questions about these Terms? Contact us at ${SUPPORT_EMAIL}. ChannelOps is operated by ChannelOps, Inc.`,
  },
];

export default function TermsPage() {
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
              Terms of service
            </h1>
            <p style={{ fontSize: 14, color: DIS, margin: 0 }}>Last updated: October 2026</p>
          </div>
          <div
            style={{
              background: ACCENT_L,
              border: `1px solid rgba(200,64,0,0.2)`,
              borderRadius: 8,
              padding: '12px 20px',
              fontSize: 13,
              color: MED,
              maxWidth: 300,
              lineHeight: 1.5,
            }}
          >
            <strong style={{ color: INK }}>Short version:</strong> Use the platform responsibly, pay your bill, and your
            data and messages are yours.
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
            <p style={{ fontSize: 12, color: SUB, margin: '0 0 10px', lineHeight: 1.5 }}>
              We'll get back to you promptly.
            </p>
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
