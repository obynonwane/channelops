'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { auth } from '../../../lib/api';

type CardItem = {
  href: string;
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  description: string;
  planBadge?: string; // e.g. "Pro", "Scale", "Growth"
};

type Section = {
  label: string;
  items: CardItem[];
};

const ICON_STYLE = { strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

const SECTIONS: Section[] = [
  {
    label: 'Team & Access',
    items: [
      {
        href: '/settings/team',
        iconBg: '#ECFDF5',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#059669" {...ICON_STYLE}>
            <path d="M11 14v-1.5a3 3 0 0 0-3-3H4a3 3 0 0 0-3 3V14" />
            <circle cx="6" cy="5.5" r="2.5" />
            <path d="M15 14v-1.3a2.5 2.5 0 0 0-1.9-2.4" />
            <path d="M11 2.1a2.5 2.5 0 0 1 0 4.8" />
          </svg>
        ),
        title: 'Team',
        description: 'Invite teammates and manage their roles and access.',
      },
      {
        href: '/settings/security',
        iconBg: '#FEF2F2',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#DC2626" {...ICON_STYLE}>
            <path d="M8 2L3 5v4c0 2.8 2.1 5.4 5 6 2.9-.6 5-3.2 5-6V5L8 2z" />
            <path d="M6 8l1.5 1.5L10.5 6" />
          </svg>
        ),
        title: 'Security & SSO',
        description: 'MFA enforcement, SAML SSO, SCIM provisioning.',
        planBadge: 'Scale',
      },
      {
        href: '/settings/spaces',
        iconBg: '#FFFBEB',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#D97706" {...ICON_STYLE}>
            <rect x="1" y="1" width="6" height="6" rx="1.5" />
            <rect x="9" y="1" width="6" height="6" rx="1.5" />
            <rect x="1" y="9" width="6" height="6" rx="1.5" />
            <rect x="9" y="9" width="6" height="6" rx="1.5" />
          </svg>
        ),
        title: 'Spaces',
        description: 'Separate operational areas for different teams.',
        planBadge: 'Pro',
      },
      {
        href: '/settings/api-keys',
        iconBg: '#F5F3FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#7C3AED" {...ICON_STYLE}>
            <path d="M9.5 2.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" />
            <path d="M6 9l-5 5M3 11.5l1.5 1.5" />
          </svg>
        ),
        title: 'API Keys',
        description: 'Programmatic access for integrations and automation.',
      },
    ],
  },
  {
    label: 'Channels & Integrations',
    items: [
      {
        href: '/settings/integrations',
        iconBg: '#EFF6FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3B82F6" {...ICON_STYLE}>
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="13" cy="4" r="1.5" />
            <circle cx="13" cy="12" r="1.5" />
            <path d="M4.5 8L11.5 4.5M4.5 8L11.5 11.5" />
          </svg>
        ),
        title: 'Connected channels',
        description: 'Connect Slack, Telegram, Discord, WhatsApp and more.',
      },
      {
        href: '/settings/crm',
        iconBg: '#ECFDF5',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#059669" {...ICON_STYLE}>
            <rect x="1" y="3" width="14" height="10" rx="1.5" />
            <path d="M1 6h14" />
          </svg>
        ),
        title: 'CRM sync',
        description: 'Import partners from HubSpot, Salesforce, and more.',
        planBadge: 'Growth',
      },
      {
        href: '/settings/byok',
        iconBg: '#FDF4FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#9333EA" {...ICON_STYLE}>
            <path d="M13 2L3 12M9.5 2.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" />
            <path d="M3 10l1.5 1.5L6 13" />
          </svg>
        ),
        title: 'Bring your own keys',
        description: 'Use your own Twilio, Meta, or provider credentials.',
        planBadge: 'Scale',
      },
      {
        href: '/settings/webhooks',
        iconBg: '#F0F9FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0284C7" {...ICON_STYLE}>
            <path d="M8 1v9M5 7l3 3 3-3" />
            <path d="M2 12h12" />
          </svg>
        ),
        title: 'Outbound webhooks',
        description: 'Stream real-time events to your own systems.',
      },
    ],
  },
  {
    label: 'Communication',
    items: [
      {
        href: '/settings/branding',
        iconBg: 'var(--color-brand-light)',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--color-brand)" {...ICON_STYLE}>
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
          </svg>
        ),
        title: 'Branding',
        description: 'Display name, logo, and what partners see from you.',
        planBadge: 'Growth',
      },
      {
        href: '/settings/whatsapp-templates',
        iconBg: '#ECFDF5',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#059669" {...ICON_STYLE}>
            <path d="M13.5 9.5a5.5 5.5 0 1 0-5.5 4H12l1.5 2V9.5z" />
          </svg>
        ),
        title: 'WhatsApp templates',
        description: 'Pre-approved message templates for WhatsApp sends.',
      },
      {
        href: '/settings/notifications',
        iconBg: '#EFF6FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3B82F6" {...ICON_STYLE}>
            <path d="M8 1a5 5 0 0 1 5 5v2l1.5 2.5h-13L3 8V6a5 5 0 0 1 5-5z" />
            <path d="M6.5 13.5a1.5 1.5 0 0 0 3 0" />
          </svg>
        ),
        title: 'Notifications',
        description: 'Email and Slack alerts for sends, failures, and approvals.',
      },
      {
        href: '/settings/approval-availability',
        iconBg: '#FFFBEB',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#D97706" {...ICON_STYLE}>
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 4.5V8l2.5 1.5" />
          </svg>
        ),
        title: 'Approval availability',
        description: 'Set out-of-office status and approval backup.',
        planBadge: 'Pro',
      },
      {
        href: '/settings/custom-fields',
        iconBg: '#F1F5F9',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#64748B" {...ICON_STYLE}>
            <path d="M2 4h12M2 8h8M2 12h5" />
            <path d="M12 9l2 2-2 2" />
          </svg>
        ),
        title: 'Custom fields',
        description: 'Add custom fields to partner records for targeting and personalization.',
      },
      {
        href: '/settings/agent-triggers',
        iconBg: '#F5F3FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#7C3AED" {...ICON_STYLE}>
            <path d="M8 1L9.5 6.5L15 8L9.5 9.5L8 15L6.5 9.5L1 8L6.5 6.5L8 1Z" />
          </svg>
        ),
        title: 'Autopilot triggers',
        description: 'Auto-draft announcements from PagerDuty, Datadog and more.',
        planBadge: 'Scale',
      },
    ],
  },
  {
    label: 'Account & Billing',
    items: [
      {
        href: '/settings/billing',
        iconBg: '#FFFBEB',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#D97706" {...ICON_STYLE}>
            <rect x="1" y="3" width="14" height="10" rx="1.5" />
            <path d="M1 7h14" />
            <path d="M4 11h2M9 11h3" />
          </svg>
        ),
        title: 'Billing & plan',
        description: 'Manage your subscription, payment method, and invoices.',
      },
      {
        href: '/settings/usage',
        iconBg: '#EFF6FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3B82F6" {...ICON_STYLE}>
            <path d="M2 14V8l3-2 3 3 3-5 3 4v6H2z" />
          </svg>
        ),
        title: 'Usage',
        description: 'Track channels, announcements, and plan limits.',
      },
      {
        href: '/settings/export',
        iconBg: '#F0F9FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0284C7" {...ICON_STYLE}>
            <path d="M8 1v9M5 7l3 3 3-3" />
            <path d="M2 12h12" />
          </svg>
        ),
        title: 'Export data',
        description: 'Download your announcements, channels, and partners as CSV.',
      },
      {
        href: '/settings/audit',
        iconBg: '#F1F5F9',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#64748B" {...ICON_STYLE}>
            <path d="M3 2h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" />
            <path d="M5 6h6M5 9h4" />
          </svg>
        ),
        title: 'Audit log',
        description: 'A full record of every action taken in your workspace.',
      },
      {
        href: '/settings/endpoint-monitors',
        iconBg: '#FEF2F2',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#DC2626" {...ICON_STYLE}>
            <path d="M1 11L4 7l3 3 3-4 3 2" />
            <circle cx="14" cy="8" r="1" />
          </svg>
        ),
        title: 'API health checks',
        description: 'Monitor partner API endpoints and alert on downtime.',
      },
      {
        href: '/settings/emergency-stop',
        iconBg: '#FEF2F2',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#DC2626" {...ICON_STYLE}>
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 5v3M8 10.5v.5" />
          </svg>
        ),
        title: 'Emergency stop',
        description: 'Immediately halt all outbound sends in an emergency.',
      },
      {
        href: '/settings/sms-registration',
        iconBg: '#F5F3FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#7C3AED" {...ICON_STYLE}>
            <rect x="3" y="1" width="10" height="14" rx="2" />
            <path d="M6 12h4" />
          </svg>
        ),
        title: 'SMS registration',
        description: '10DLC brand and campaign registration for US SMS.',
        planBadge: 'Scale',
      },
      {
        href: '/settings/branded-reach',
        iconBg: 'var(--color-brand-light)',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--color-brand)" {...ICON_STYLE}>
            <path d="M2 8h2l2-5 4 10 2-5h2" />
          </svg>
        ),
        title: 'Branded Reach',
        description: 'Alphanumeric sender IDs, enhanced email branding, and RCS.',
        planBadge: 'Scale',
      },
      {
        href: '/settings/dsar',
        iconBg: '#F0FDFA',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0D9488" {...ICON_STYLE}>
            <path d="M8 1a5 5 0 1 1 0 10A5 5 0 0 1 8 1z" />
            <path d="M8 15v-3" />
            <path d="M5 12.5l1.5-1.5" />
            <path d="M11 12.5l-1.5-1.5" />
          </svg>
        ),
        title: 'Data requests (DSAR)',
        description: 'Export or delete personal data for GDPR / CCPA compliance.',
        planBadge: 'Pro',
      },
      {
        href: '/settings/legal-hold',
        iconBg: '#FEF9C3',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#CA8A04" {...ICON_STYLE}>
            <path d="M8 1l7 3v4c0 4-7 7-7 7S1 12 1 8V4l7-3z" />
          </svg>
        ),
        title: 'Legal holds',
        description: 'Preserve records during litigation or regulatory investigations.',
        planBadge: 'Scale',
      },
      {
        href: '/settings/archive',
        iconBg: '#F5F3FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#7C3AED" {...ICON_STYLE}>
            <rect x="1" y="4" width="14" height="10" rx="1.5" />
            <path d="M5 4V2.5A1.5 1.5 0 0 1 6.5 1h3A1.5 1.5 0 0 1 11 2.5V4" />
            <path d="M5.5 9h5" />
          </svg>
        ),
        title: 'Message archive',
        description: 'Tamper-evident archive of every outbound announcement for compliance.',
        planBadge: 'Scale',
      },
      {
        href: '/settings/sla',
        iconBg: '#EFF6FF',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#2563EB" {...ICON_STYLE}>
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 4.5V8l2.5 2.5" />
          </svg>
        ),
        title: 'SLA tracking',
        description: 'Set response-time targets and get alerted on breaches.',
        planBadge: 'Pro',
      },
      {
        href: '/settings/scheduled-reports',
        iconBg: '#F0FDF4',
        icon: (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#16A34A" {...ICON_STYLE}>
            <rect x="1.5" y="3" width="13" height="11" rx="1.5" />
            <path d="M5 1.5v3M11 1.5v3M1.5 7h13" />
            <path d="M4.5 10h3M4.5 12.5h5" />
          </svg>
        ),
        title: 'Scheduled reports',
        description: 'Email weekly or monthly delivery summaries to your team.',
        planBadge: 'Pro',
      },
    ],
  },
];

function SettingsCard({ item }: { item: CardItem }) {
  return (
    <Link
      href={item.href}
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: '16px 18px',
        textDecoration: 'none',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 14,
        transition: 'border-color 150ms, box-shadow 150ms',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(200,64,0,0.05)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = 'none';
      }}
    >
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: 8,
          background: item.iconBg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {item.icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>{item.title}</p>
          {item.planBadge && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: 4,
                background: 'var(--color-brand-light)',
                color: 'var(--color-brand)',
                border: '1px solid var(--color-brand-border)',
                whiteSpace: 'nowrap',
              }}
            >
              {item.planBadge}+
            </span>
          )}
        </div>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.4, margin: 0 }}>
          {item.description}
        </p>
      </div>
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="var(--color-text-disabled)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ flexShrink: 0, marginTop: 3 }}
      >
        <path d="M2 6h8M6 2l4 4-4 4" />
      </svg>
    </Link>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    auth
      .session()
      .then((s) => {
        if (s.user) setUser(s.user);
      })
      .catch(() => {});
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await auth.signOut();
      router.push('/sign-in');
    } catch {
      setSigningOut(false);
    }
  }

  const initials = user
    ? user.name
        .split(' ')
        .map((w: string) => w[0] ?? '')
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '';

  return (
    <div style={{ maxWidth: 1040 }}>
      {/* Header with profile */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 32,
          gap: 20,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: 'var(--color-text)',
              marginBottom: 4,
              letterSpacing: '-0.01em',
            }}
          >
            Settings
          </h1>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Manage your account, workspace, and integrations.
          </p>
        </div>

        {/* Profile pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 10,
            padding: '10px 16px',
            flexShrink: 0,
          }}
        >
          {user ? (
            <>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'var(--color-brand-light)',
                  border: '1px solid var(--color-brand-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--color-brand)',
                }}
              >
                {initials}
              </div>
              <div>
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>{user.name}</p>
                <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', margin: 0 }}>{user.email}</p>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="skeleton" style={{ width: 100, height: 12 }} />
              <div className="skeleton" style={{ width: 140, height: 10 }} />
            </div>
          )}
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            style={{
              padding: '5px 12px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 500,
              background: 'none',
              border: '1px solid var(--color-border)',
              color: '#DC2626',
              cursor: 'pointer',
              opacity: signingOut ? 0.5 : 1,
              whiteSpace: 'nowrap',
              marginLeft: 4,
            }}
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>

      {/* Settings sections */}
      {SECTIONS.map((section) => (
        <div key={section.label} style={{ marginBottom: 32 }}>
          <h2
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--color-text-secondary)',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              marginBottom: 12,
            }}
          >
            {section.label}
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 10,
            }}
          >
            {section.items.map((item) => (
              <SettingsCard key={item.href} item={item} />
            ))}
          </div>
        </div>
      ))}

      {/* Suppression list (less prominent, bottom) */}
      <div style={{ marginTop: 8, paddingTop: 24, borderTop: '1px solid var(--color-border)' }}>
        <a
          href="/channels/suppression"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            color: 'var(--color-text-secondary)',
            textDecoration: 'none',
            padding: '8px 12px',
            borderRadius: 6,
            transition: 'background 150ms, color 150ms',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = 'var(--color-surface)';
            (e.currentTarget as HTMLElement).style.color = 'var(--color-text)';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background = 'transparent';
            (e.currentTarget as HTMLElement).style.color = 'var(--color-text-secondary)';
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="8" cy="8" r="6.5" />
            <path d="M4 12L12 4" />
          </svg>
          Suppression list
          <span style={{ fontSize: 11, color: 'var(--color-text-disabled)' }}>Channels excluded from all sends</span>
        </a>
      </div>
    </div>
  );
}
