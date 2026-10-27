'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { auth } from '../lib/api';

type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
};

const WORKSPACE_NAV: NavItem[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="1" y="1" width="6" height="6" rx="1.5" />
        <rect x="9" y="1" width="6" height="6" rx="1.5" />
        <rect x="1" y="9" width="6" height="6" rx="1.5" />
        <rect x="9" y="9" width="6" height="6" rx="1.5" />
      </svg>
    ),
  },
  {
    href: '/announcements',
    label: 'Announcements',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2 4h12M2 8h8M2 12h5" strokeLinecap="round" />
        <path d="M13 10l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/reminders',
    label: 'Reminders',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/conversations',
    label: 'Conversations',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h8A1.5 1.5 0 0 1 12 3.5v5A1.5 1.5 0 0 1 10.5 10H8l-3 2.5V10H2.5A1.5 1.5 0 0 1 1 8.5z" strokeLinejoin="round" />
      </svg>
    ),
  },
];

const PEOPLE_NAV: NavItem[] = [
  {
    href: '/channels',
    label: 'Channels',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="3" cy="8" r="1.5" />
        <circle cx="13" cy="4" r="1.5" />
        <circle cx="13" cy="12" r="1.5" />
        <path d="M4.5 8L11.5 4.5M4.5 8L11.5 11.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: '/partners',
    label: 'Partners',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M11 14v-1.5a3 3 0 0 0-3-3H4a3 3 0 0 0-3 3V14" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="6" cy="5.5" r="2.5" />
        <path d="M15 14v-1.3a2.5 2.5 0 0 0-1.9-2.4" strokeLinecap="round" />
        <path d="M11 2.1a2.5 2.5 0 0 1 0 4.8" strokeLinecap="round" />
      </svg>
    ),
  },
];

const TOOLS_NAV: NavItem[] = [
  {
    href: '/ask',
    label: 'Ask AI',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M8 1L9.5 6.5L15 8L9.5 9.5L8 15L6.5 9.5L1 8L6.5 6.5L8 1Z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/settings/integrations',
    label: 'Integrations',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M6 2H2v4M10 14h4v-4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M2 6l4-4 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="2.5" />
        <path d="M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M3.4 12.6l.7-.7M11.9 4.1l.7-.7" strokeLinecap="round" />
      </svg>
    ),
  },
];

const SECTION_LABEL_STYLE: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 600,
  color: 'rgba(255,255,255,0.28)',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  padding: '0 10px',
  marginBottom: 4,
  marginTop: 4,
  display: 'block',
};

function NavLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const isActive =
    item.href === '/dashboard'
      ? pathname === '/dashboard'
      : pathname.startsWith(item.href);

  return (
    <Link href={item.href} className={`nav-item ${isActive ? 'active' : ''}`}>
      {item.icon}
      {item.label}
    </Link>
  );
}

function UserBlock() {
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);

  useEffect(() => {
    auth.session()
      .then(s => { if (s.user) setUser(s.user); })
      .catch(() => {});
  }, []);

  const initials = user
    ? user.name.split(' ').map((w: string) => w[0] ?? '').join('').slice(0, 2).toUpperCase()
    : '..';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 6,
        cursor: 'default',
      }}
    >
      <div
        style={{
          width: 28,
          height: 28,
          borderRadius: 7,
          background: 'rgba(200,64,0,0.3)',
          border: '1px solid rgba(200,64,0,0.4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 10,
          fontWeight: 700,
          color: '#F4956A',
          flexShrink: 0,
          letterSpacing: '0.03em',
        }}
      >
        {initials}
      </div>
      <div style={{ minWidth: 0 }}>
        {user ? (
          <>
            <p style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'rgba(255,255,255,0.85)',
              margin: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {user.name}
            </p>
            <p style={{
              fontSize: 10,
              color: 'rgba(255,255,255,0.35)',
              margin: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {user.email}
            </p>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div className="skeleton" style={{ width: 80, height: 11, borderRadius: 3, background: 'rgba(255,255,255,0.08)' }} />
            <div className="skeleton" style={{ width: 120, height: 9, borderRadius: 3, background: 'rgba(255,255,255,0.05)' }} />
          </div>
        )}
      </div>
    </div>
  );
}

export function SidebarNav() {
  return (
    <aside
      className="flex flex-col shrink-0 h-full"
      style={{
        width: 'var(--sidebar-width)',
        background: '#0C0D10',
        borderRight: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      {/* Wordmark */}
      <div
        className="flex items-center px-4 h-14 shrink-0"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
      >
        <div className="flex items-center gap-2.5">
          <div style={{
            width: 22,
            height: 22,
            borderRadius: 5,
            background: '#C84000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
              <path d="M1 3h10M1 6h7M1 9h4" />
            </svg>
          </div>
          <span style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(255,255,255,0.9)', letterSpacing: '-0.01em' }}>
            ChannelOps
          </span>
        </div>
      </div>

      {/* Primary nav */}
      <nav className="flex flex-col p-3 flex-1 overflow-y-auto" style={{ gap: 0 }}>
        <span style={SECTION_LABEL_STYLE}>Workspace</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginBottom: 16 }}>
          {WORKSPACE_NAV.map(item => (
            <NavLink key={item.href} item={item} />
          ))}
        </div>

        <span style={SECTION_LABEL_STYLE}>People</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginBottom: 16 }}>
          {PEOPLE_NAV.map(item => (
            <NavLink key={item.href} item={item} />
          ))}
        </div>

        <span style={SECTION_LABEL_STYLE}>Tools</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {TOOLS_NAV.map(item => (
            <NavLink key={item.href} item={item} />
          ))}
        </div>
      </nav>

      {/* User info at bottom */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '6px 4px 8px' }}>
        <UserBlock />
      </div>
    </aside>
  );
}
