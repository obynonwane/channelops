'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

type NavItem = { href: string; label: string; icon: React.ReactNode };

const ICON = (d: string) => (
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
    <path d={d} />
  </svg>
);

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Account',
    items: [
      { href: '/settings', label: 'Overview', icon: ICON('M2 4h12M2 8h8M2 12h5') },
      {
        href: '/settings/security',
        label: 'Security',
        icon: ICON('M8 2L3 5v4c0 2.8 2.1 5.4 5 6 2.9-.6 5-3.2 5-6V5L8 2z'),
      },
      {
        href: '/settings/api-keys',
        label: 'API Keys',
        icon: ICON('M9.5 2.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM6 9l-5 5M3 11.5l1.5 1.5'),
      },
      {
        href: '/settings/byok',
        label: 'BYOK credentials',
        icon: ICON('M8 2L3 5v4c0 2.8 2.1 5.4 5 6 2.9-.6 5-3.2 5-6V5L8 2zM6 8l1.5 1.5L10 6'),
      },
      {
        href: '/settings/notifications',
        label: 'Notifications',
        icon: ICON('M8 1a5 5 0 0 1 5 5v2l1.5 2.5h-13L3 8V6a5 5 0 0 1 5-5zM6.5 13.5a1.5 1.5 0 0 0 3 0'),
      },
    ],
  },
  {
    section: 'Partners',
    items: [{ href: '/settings/custom-fields', label: 'Custom fields', icon: ICON('M3 4h10M3 8h7M3 12h5') }],
  },
  {
    section: 'Workspace',
    items: [
      {
        href: '/settings/team',
        label: 'Team',
        icon: ICON('M11 14v-1.5a3 3 0 0 0-3-3H4a3 3 0 0 0-3 3V14M6 5.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5'),
      },
      { href: '/settings/spaces', label: 'Spaces', icon: ICON('M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z') },
      {
        href: '/settings/branding',
        label: 'Branding',
        icon: ICON('M8 1v2M8 13v2M1 8h2M13 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4'),
      },
      {
        href: '/settings/email-domains',
        label: 'Email domains',
        icon: ICON('M1 4h14v8a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V4zm0 0l7 5 7-5'),
      },
      {
        href: '/settings/branded-reach',
        label: 'Branded Reach',
        icon: ICON('M8 1l1.5 4.5H15l-4.5 3 1.5 4.5L8 11l-4 2.5 1.5-4.5L1 6h5.5L8 1z'),
      },
      { href: '/settings/billing', label: 'Billing', icon: ICON('M1 4h14v8H1zM1 7h14') },
      {
        href: '/settings/emergency-stop',
        label: 'Emergency stop',
        icon: ICON('M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5 8h6'),
      },
      {
        href: '/settings/approval-availability',
        label: 'Approval availability',
        icon: ICON('M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5 8l2 2 4-4'),
      },
    ],
  },
  {
    section: 'Integrations',
    items: [
      {
        href: '/settings/integrations',
        label: 'Integrations',
        icon: ICON('M6 10l4-4M5 8L3.5 9.5a2.1 2.1 0 003 3L8 11M11 8l1.5-1.5a2.1 2.1 0 00-3-3L8 5'),
      },
      {
        href: '/settings/whatsapp-templates',
        label: 'WhatsApp templates',
        icon: ICON('M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5 8h6M5 5.5l3 2.5 3-2.5'),
      },
      {
        href: '/settings/sms-registration',
        label: 'SMS registration',
        icon: ICON('M4 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6v4M6 8h4'),
      },
      {
        href: '/settings/sms',
        label: 'SMS credits',
        icon: ICON('M3 4h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM1 8h14M5 4v8M11 4v8'),
      },
      {
        href: '/settings/whatsapp-credits',
        label: 'WhatsApp credits',
        icon: ICON(
          'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5.5 7.5A2.5 2.5 0 0 0 8 10a2.5 2.5 0 0 0 2.5-2.5M3 11l1.5-1.5M13 11l-1.5-1.5',
        ),
      },
      {
        href: '/settings/line-credits',
        label: 'LINE credits',
        icon: ICON(
          'M8 1C4.134 1 1 3.91 1 7.5c0 3.255 2.584 5.977 6.098 6.42.237.052.56.158.642.364.073.187.048.48.023.668l-.103.633c-.032.187-.147.731.64.399.788-.333 4.247-2.503 5.795-4.285C15.18 10.38 15 8.987 15 7.5 15 3.91 11.866 1 8 1z',
        ),
      },
      {
        href: '/settings/viber-credits',
        label: 'Viber credits',
        icon: ICON(
          'M8 1a7 7 0 0 0-5.197 11.69l-.67 2.48 2.54-.647A7 7 0 1 0 8 1zm0 12.6a5.6 5.6 0 1 1 0-11.2 5.6 5.6 0 0 1 0 11.2zM5.5 6.3c.1-.55.5-.95.95-1.05.3-.05.6 0 .85.15l.4.3c.2.15.2.4.05.6l-.35.45c-.1.15-.1.35 0 .5.3.4.7.75 1.1 1.05.15.1.35.1.5 0l.45-.35c.2-.15.45-.1.6.05l.3.4c.15.25.2.55.15.85-.1.45-.5.85-1.05.95C7.5 10.4 5.6 8.5 5.5 6.3z',
        ),
      },
      { href: '/settings/webhooks', label: 'Webhooks', icon: ICON('M8 1v9M5 7l3 3 3-3M2 12h12') },
      {
        href: '/settings/agent-triggers',
        label: 'Agent triggers',
        icon: ICON('M8 1L9.5 6.5L15 8L9.5 9.5L8 15L6.5 9.5L1 8L6.5 6.5L8 1Z'),
      },
      { href: '/settings/crm', label: 'CRM sync', icon: ICON('M1 3h14v10H1zM1 6h14') },
    ],
  },
  {
    section: 'Data',
    items: [
      { href: '/settings/endpoint-monitors', label: 'Monitors', icon: ICON('M1 11L4 7l3 3 3-4 3 2') },
      { href: '/settings/sla', label: 'SLA', icon: ICON('M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM8 4v4l3 3') },
      {
        href: '/settings/scheduled-reports',
        label: 'Scheduled reports',
        icon: ICON('M3 2h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM5 6h6M5 9h4M5 12h3'),
      },
      {
        href: '/settings/audit',
        label: 'Audit log',
        icon: ICON('M3 2h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM5 6h6M5 9h4'),
      },
      { href: '/settings/usage', label: 'Usage', icon: ICON('M2 14V8l3-2 3 3 3-5 3 4v6H2z') },
      { href: '/settings/export', label: 'Export', icon: ICON('M8 1v9M5 7l3 3 3-3M2 12h12') },
      { href: '/settings/archive', label: 'Message archive', icon: ICON('M2 4h12v2H2zM4 6h8l-1 8H5L4 6z') },
    ],
  },
  {
    section: 'Compliance',
    items: [
      {
        href: '/settings/dsar',
        label: 'Data requests (DSAR)',
        icon: ICON('M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5 8h6M8 5v6'),
      },
      {
        href: '/settings/legal-hold',
        label: 'Legal hold',
        icon: ICON('M8 2L3 5v4c0 2.8 2.1 5.4 5 6 2.9-.6 5-3.2 5-6V5L8 2z'),
      },
    ],
  },
];

function isActiveHref(pathname: string, href: string): boolean {
  return href === '/settings' ? pathname === '/settings' : pathname === href || pathname.startsWith(`${href}/`);
}

export function SettingsNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = NAV.flatMap((g) => g.items).find((i) => isActiveHref(pathname, i.href))?.label ?? 'Settings';

  return (
    <aside
      className="w-full md:w-[200px] md:shrink-0 border-b md:border-b-0 md:border-r py-2 md:py-6 md:overflow-y-auto"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <button
        type="button"
        className="md:hidden w-full flex items-center justify-between px-4 text-sm font-semibold"
        style={{ minHeight: 44, color: 'var(--color-text)', background: 'transparent', border: 'none' }}
        aria-expanded={open}
        aria-controls="settings-menu-list"
        onClick={() => setOpen((o) => !o)}
      >
        <span>Settings: {current}</span>
        <span aria-hidden>{open ? '▲' : '▼'}</span>
      </button>
      <div
        id="settings-menu-list"
        className={`${open ? 'block' : 'hidden'} md:block max-h-[60vh] md:max-h-none overflow-y-auto md:overflow-visible`}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) setOpen(false);
        }}
      >
        {NAV.map((group) => (
          <div key={group.section} style={{ marginBottom: 20 }}>
            <span
              style={{
                display: 'block',
                fontSize: 10,
                fontWeight: 600,
                color: 'var(--color-text-disabled)',
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                padding: '0 16px',
                marginBottom: 4,
              }}
            >
              {group.section}
            </span>
            {group.items.map((item) => {
              const isActive = isActiveHref(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 16px',
                    fontSize: 13,
                    fontWeight: isActive ? 600 : 400,
                    color: isActive ? 'var(--color-brand)' : 'var(--color-text-secondary)',
                    background: isActive ? 'var(--color-brand-light)' : 'transparent',
                    textDecoration: 'none',
                    transition: 'background 100ms, color 100ms',
                    borderRight: isActive ? '2px solid var(--color-brand)' : '2px solid transparent',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      (e.currentTarget as HTMLElement).style.background = 'var(--color-surface-subtle)';
                      (e.currentTarget as HTMLElement).style.color = 'var(--color-text)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      (e.currentTarget as HTMLElement).style.background = 'transparent';
                      (e.currentTarget as HTMLElement).style.color = 'var(--color-text-secondary)';
                    }
                  }}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </aside>
  );
}
