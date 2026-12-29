import Link from 'next/link';
import { PublicPage } from '../../components/PublicLayout';
import { SUPPORT_EMAIL } from '@/lib/support-email';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const SURF2 = '#F7F6F3';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';

const QUICK_LINKS = [
  {
    icon: '⚡',
    title: 'Quick start',
    desc: 'Send your first announcement in under 3 minutes.',
    href: '#getting-started',
  },
  {
    icon: '🔗',
    title: 'Connect channels',
    desc: 'Authenticate Slack, Telegram, Discord, WhatsApp, and more.',
    href: '#platforms',
  },
  {
    icon: '📣',
    title: 'Announcements',
    desc: 'Write once. Format natively. Deliver everywhere simultaneously.',
    href: '#announcements',
  },
  {
    icon: '🔒',
    title: 'Security & SSO',
    desc: 'SAML, SCIM, MFA, and data controls.',
    href: '#security',
  },
];

const PLATFORMS = [
  {
    id: 'slack',
    name: 'Slack',
    color: '#4A154B',
    dot: '#ECB22E',
    desc: 'Connect your Slack workspace via OAuth. ChannelOps posts formatted mrkdwn messages to any channel you select. Partners confirm with a slash command or button click.',
    features: ['OAuth workspace install', 'Channel selection', 'mrkdwn formatting', 'Button-based confirmations'],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    color: '#0088CC',
    dot: '#0088CC',
    desc: 'Add the ChannelOps bot to any group or channel. Messages are delivered in Telegram HTML with inline keyboard buttons for one-tap confirmations.',
    features: ['Bot setup', 'Group & channel targeting', 'HTML formatting', 'Inline keyboard confirmations'],
  },
  {
    id: 'discord',
    name: 'Discord',
    color: '#5865F2',
    dot: '#5865F2',
    desc: 'Invite the ChannelOps bot to your server and select target channels. Messages arrive as rich embeds. Partners acknowledge with interactive buttons.',
    features: ['Bot invite & permissions', 'Server targeting', 'Embed formatting', 'Button acknowledgements'],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    color: '#25D366',
    dot: '#25D366',
    desc: 'Connect your WhatsApp Business account. Messages are delivered via approved templates with rich media support and read-receipt tracking.',
    features: ['Business API setup', 'Template registration', 'Media messages', 'Read-receipt tracking'],
  },
  {
    id: 'teams',
    name: 'Microsoft Teams',
    color: '#6264A7',
    dot: '#6264A7',
    desc: 'Register an Azure app and install it in your Teams tenant. Announcements arrive as adaptive cards with action buttons for confirmation.',
    features: [
      'Azure app registration',
      'Adaptive card formatting',
      'Team & channel targeting',
      'Action button confirmations',
    ],
  },
  {
    id: 'google-chat',
    name: 'Google Chat',
    color: '#00AC47',
    dot: '#00AC47',
    desc: 'OAuth into Google Chat and select the spaces you want to reach. Messages are delivered as rich cards with action buttons. Uses the Chat API with a webhook fallback.',
    features: ['Google OAuth space picker', 'Rich card formatting', 'Action button confirmations', 'Webhook fallback'],
  },
  {
    id: 'line',
    name: 'Line',
    color: '#00B900',
    dot: '#00B900',
    desc: 'Connect a Line Official Account and deliver messages to your Line groups and channels. Formatted messages with rich menu buttons for confirmations.',
    features: [
      'Line Official Account setup',
      'Group & channel targeting',
      'Rich message formatting',
      'Button confirmations',
    ],
  },
  {
    id: 'viber',
    name: 'Viber',
    color: '#7360F2',
    dot: '#7360F2',
    desc: 'Connect a Viber Service Message account and broadcast to your Viber subscribers. Supports rich media and text messages with confirmation tracking.',
    features: ['Viber bot token setup', 'Subscriber targeting', 'Rich media support', 'Confirmation tracking'],
  },
  {
    id: 'mattermost',
    name: 'Mattermost',
    color: '#0058CC',
    dot: '#0058CC',
    desc: 'Paste an Incoming Webhook URL from your Mattermost instance. Messages are delivered to any channel with markdown formatting. No special permissions required.',
    features: ['Webhook URL setup', 'Markdown formatting', 'Channel targeting', 'No bot permissions required'],
  },
  {
    id: 'rocketchat',
    name: 'Rocket.Chat',
    color: '#F5455C',
    dot: '#F5455C',
    desc: 'Paste a Rocket.Chat Incoming Webhook URL. Messages arrive with full markdown support in any channel. Works with self-hosted and cloud Rocket.Chat instances.',
    features: ['Incoming webhook setup', 'Markdown formatting', 'Self-hosted & cloud support', 'Channel targeting'],
  },
  {
    id: 'sms',
    name: 'SMS',
    color: '#374151',
    dot: '#374151',
    desc: 'Send SMS to partners worldwide via Twilio. Supports STOP suppression, frequency capping, and 10DLC registration for US senders. BYOK credentials supported.',
    features: ['Twilio integration', '10DLC registration (US)', 'STOP suppression', 'BYOK credentials'],
  },
  {
    id: 'email',
    name: 'Email',
    color: '#374151',
    dot: '#374151',
    desc: 'Authenticate your sending domain and reach partners without any platform install. Confirmations are tracked via reply-to addresses and tracking links.',
    features: [
      'Domain authentication',
      'HTML email rendering',
      'Reply-to confirmation tracking',
      'Open & click analytics',
    ],
  },
];

const SECURITY_ITEMS = [
  {
    id: 'sso',
    title: 'SSO / SAML',
    icon: '🔑',
    desc: 'Connect any SAML 2.0 identity provider — Okta, Azure AD, Google Workspace, and more. Users sign in with their existing corporate credentials. Configure per-org.',
  },
  {
    id: 'scim',
    title: 'SCIM provisioning',
    icon: '👥',
    desc: 'Automatically provision and deprovision users when they join or leave your organisation in Okta or Azure AD. No manual invite management required.',
  },
  {
    id: 'mfa',
    title: 'Two-factor sign-in',
    icon: '🛡️',
    desc: 'Require two-factor sign-in for every member who signs in with a password. They set it up with an authenticator app, and get backup codes once. Sign-ins through Google or your company’s identity provider follow that provider’s own rules. An admin can reset a member’s two-factor if they lose their phone.',
  },
  {
    id: 'data-residency',
    title: 'Data residency',
    icon: '🌍',
    desc: 'Choose which region your data lives in — US, EU, or APAC. Message content never leaves your chosen region. Fully compliant with GDPR and regional data regulations.',
  },
  {
    id: 'audit-logs',
    title: 'Audit logs',
    icon: '📋',
    desc: 'Every action — announcement created, channel connected, member invited, settings changed — is recorded with a timestamp, actor, and IP address. Exportable as CSV or JSON.',
  },
];

export default function DocsPage() {
  return (
    <PublicPage>
      {/* ── Hero ── */}
      <div style={{ borderBottom: `1px solid ${BORDER}`, padding: '72px 60px 56px', background: SURF }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <p
            style={{
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: ACCENT,
              marginBottom: 16,
            }}
          >
            Documentation
          </p>
          <h1
            style={{
              fontSize: 48,
              fontWeight: 800,
              letterSpacing: '-0.035em',
              color: INK,
              margin: '0 0 20px',
              lineHeight: 1.1,
            }}
          >
            Everything you need,
            <br />
            from setup to scale
          </h1>
          <p style={{ fontSize: 16, color: SUB, lineHeight: 1.7, margin: '0 0 36px', maxWidth: 560 }}>
            Connect your first channel in minutes. Deliver partner messages across every platform with full confirmation
            tracking.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link
              href="/sign-up"
              style={{
                background: ACCENT,
                color: '#fff',
                borderRadius: 6,
                padding: '11px 22px',
                fontSize: 14,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Get started free
            </Link>
            <a
              href="#getting-started"
              style={{
                background: 'transparent',
                color: MED,
                border: `1px solid ${BORDER}`,
                borderRadius: 6,
                padding: '11px 22px',
                fontSize: 14,
                fontWeight: 500,
                textDecoration: 'none',
              }}
            >
              Read the docs ↓
            </a>
          </div>
        </div>
      </div>

      {/* ── Quick links ── */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '56px 60px 0' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
          {QUICK_LINKS.map((q) => (
            <a key={q.title} href={q.href} style={{ textDecoration: 'none' }}>
              <div
                style={{
                  background: SURF,
                  border: `1px solid ${BORDER}`,
                  borderRadius: 10,
                  padding: '24px',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 24, display: 'block', marginBottom: 12 }}>{q.icon}</span>
                <p style={{ fontSize: 15, fontWeight: 700, color: INK, margin: '0 0 6px' }}>{q.title}</p>
                <p style={{ fontSize: 13, color: SUB, margin: 0, lineHeight: 1.55 }}>{q.desc}</p>
              </div>
            </a>
          ))}
        </div>
      </div>

      {/* ── Getting started ── */}
      <div
        id="getting-started"
        style={{ maxWidth: 1200, margin: '0 auto', padding: '64px 60px 0', scrollMarginTop: 80 }}
      >
        <SectionLabel>Getting started</SectionLabel>
        <h2 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.025em', color: INK, margin: '0 0 8px' }}>
          Up and running in minutes
        </h2>
        <p style={{ fontSize: 15, color: SUB, margin: '0 0 36px', lineHeight: 1.6 }}>
          No complex setup. Connect a channel, write a message, send it everywhere.
        </p>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            border: `1px solid ${BORDER}`,
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          {[
            {
              step: '01',
              title: 'Create your workspace',
              desc: 'Sign up with your work email. Your organisation and first space are created automatically.',
            },
            {
              step: '02',
              title: 'Connect a channel',
              desc: 'Go to Channels → Add channel. Authenticate Slack, Telegram, Discord, WhatsApp, or Email in under 60 seconds.',
            },
            {
              step: '03',
              title: 'Write your message',
              desc: 'Open Announcements → New. Write once in plain Markdown. ChannelOps formats it natively for every connected platform.',
            },
            {
              step: '04',
              title: 'Send a test',
              desc: 'Preview how the message looks on each platform. Send a test to your test channels to confirm delivery before going live.',
            },
            {
              step: '05',
              title: 'Go live',
              desc: 'Hit Send. Your message goes to every live channel simultaneously. Watch confirmations arrive in real time.',
            },
          ].map((item, i, arr) => (
            <div
              key={item.step}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 24,
                padding: '24px 28px',
                background: SURF,
                borderBottom: i < arr.length - 1 ? `1px solid ${BORDER}` : undefined,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: ACCENT,
                  background: ACCENT_L,
                  borderRadius: 6,
                  padding: '4px 8px',
                  flexShrink: 0,
                  marginTop: 2,
                  letterSpacing: '0.04em',
                }}
              >
                {item.step}
              </span>
              <div>
                <p style={{ fontSize: 15, fontWeight: 700, color: INK, margin: '0 0 4px' }}>{item.title}</p>
                <p style={{ fontSize: 14, color: SUB, margin: 0, lineHeight: 1.6 }}>{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Core concepts ── */}
      <div id="announcements" style={{ maxWidth: 1200, margin: '0 auto', padding: '64px 60px 0', scrollMarginTop: 80 }}>
        <SectionLabel>Core concepts</SectionLabel>
        <h2 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.025em', color: INK, margin: '0 0 8px' }}>
          How ChannelOps works
        </h2>
        <p style={{ fontSize: 15, color: SUB, margin: '0 0 36px', lineHeight: 1.6 }}>
          A few key concepts that cover everything the platform does.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
          {[
            {
              title: 'Announcements',
              desc: 'A message authored once and delivered natively across every connected channel simultaneously. One source, infinite reach.',
            },
            {
              title: 'Reminders',
              desc: 'Recurring check-ins that re-send on a schedule until every partner acknowledges. Set it once, ChannelOps chases until done.',
            },
            {
              title: 'Channels',
              desc: 'A connected Slack workspace, Telegram group, Discord server, or other platform endpoint. Add as many as you need.',
            },
            {
              title: 'Spaces',
              desc: 'Isolated operational contexts within your org — separate partner networks, business units, or regions, each with their own channels and team.',
            },
            {
              title: 'Previews',
              desc: 'The platform-native rendering of an announcement. One preview per platform, fanned out to all channels on that platform simultaneously.',
            },
            {
              title: 'Confirmations',
              desc: 'An acknowledgement that a partner has received and acted on a message. Tracked per-target, per-channel, in real time.',
            },
          ].map((c) => (
            <div
              key={c.title}
              style={{ background: SURF, border: `1px solid ${BORDER}`, borderRadius: 10, padding: '24px' }}
            >
              <p style={{ fontSize: 15, fontWeight: 700, color: INK, margin: '0 0 8px' }}>{c.title}</p>
              <p style={{ fontSize: 13, color: SUB, margin: 0, lineHeight: 1.6 }}>{c.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Platform guides ── */}
      <div id="platforms" style={{ maxWidth: 1200, margin: '0 auto', padding: '64px 60px 0', scrollMarginTop: 80 }}>
        <SectionLabel>Platform guides</SectionLabel>
        <h2 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.025em', color: INK, margin: '0 0 8px' }}>
          Every channel, natively
        </h2>
        <p style={{ fontSize: 15, color: SUB, margin: '0 0 36px', lineHeight: 1.6 }}>
          ChannelOps formats messages in each platform's native syntax. No generic formatting, no compromises.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {PLATFORMS.map((p) => (
            <div
              id={p.id}
              key={p.id}
              style={{
                background: SURF,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: '28px 32px',
                display: 'flex',
                gap: 32,
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                scrollMarginTop: 80,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '0 0 160px' }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: p.dot, flexShrink: 0 }} />
                <span style={{ fontSize: 16, fontWeight: 700, color: INK }}>{p.name}</span>
              </div>
              <div style={{ flex: 1, minWidth: 240 }}>
                <p style={{ fontSize: 14, color: MED, lineHeight: 1.65, margin: '0 0 16px' }}>{p.desc}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {p.features.map((f) => (
                    <span
                      key={f}
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: MED,
                        background: SURF2,
                        border: `1px solid ${BORDER}`,
                        borderRadius: 4,
                        padding: '3px 10px',
                      }}
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Security ── */}
      <div id="security" style={{ maxWidth: 1200, margin: '0 auto', padding: '64px 60px 0', scrollMarginTop: 80 }}>
        <SectionLabel>Security & compliance</SectionLabel>
        <h2 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.025em', color: INK, margin: '0 0 8px' }}>
          Secure from day one
        </h2>
        <p style={{ fontSize: 15, color: SUB, margin: '0 0 36px', lineHeight: 1.6 }}>
          Every security feature is included for every customer. You pay per seat.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
          {SECURITY_ITEMS.map((s) => (
            <div
              id={s.id}
              key={s.id}
              style={{
                background: SURF,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: '24px',
                scrollMarginTop: 80,
              }}
            >
              <div style={{ fontSize: 24, marginBottom: 12 }}>{s.icon}</div>
              <p style={{ fontSize: 15, fontWeight: 700, color: INK, margin: '0 0 8px' }}>{s.title}</p>
              <p style={{ fontSize: 13, color: SUB, margin: 0, lineHeight: 1.6 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Support CTA ── */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '56px 60px 80px' }}>
        <div
          style={{
            background: SURF,
            border: `1px solid ${BORDER}`,
            borderRadius: 12,
            padding: '40px 48px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 24,
          }}
        >
          <div>
            <p style={{ fontSize: 18, fontWeight: 800, color: INK, margin: '0 0 6px', letterSpacing: '-0.02em' }}>
              Need help?
            </p>
            <p style={{ fontSize: 14, color: SUB, margin: 0 }}>
              Can't find what you're looking for? The team replies within one business day.
            </p>
          </div>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: ACCENT,
              color: '#fff',
              borderRadius: 6,
              padding: '11px 22px',
              fontSize: 14,
              fontWeight: 600,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            Contact support →
          </a>
        </div>
      </div>
    </PublicPage>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: ACCENT,
        marginBottom: 10,
      }}
    >
      {children}
    </p>
  );
}
