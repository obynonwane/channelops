'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { auth, onboarding } from '../lib/api';
import { START_TOUR_EVENT } from './tour-steps';
import { useSpace } from '../contexts/SpaceContext';

function isAdminRole(role: string | null | undefined): boolean {
  return role === 'org_admin' || role === 'org_owner';
}

const APP_NAME = process.env['NEXT_PUBLIC_APP_NAME'] ?? 'ChannelOps';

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
    href: '/spaces',
    label: 'Spaces',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="1" y="1" width="6" height="6" rx="1.5" />
        <rect x="9" y="1" width="6" height="4" rx="1.5" />
        <rect x="1" y="9" width="14" height="6" rx="1.5" />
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
        <path
          d="M1 3.5A1.5 1.5 0 0 1 2.5 2h8A1.5 1.5 0 0 1 12 3.5v5A1.5 1.5 0 0 1 10.5 10H8l-3 2.5V10H2.5A1.5 1.5 0 0 1 1 8.5z"
          strokeLinejoin="round"
        />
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
  {
    href: '/segments',
    label: 'Segments',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 1.5v13M1.5 8h13" strokeLinecap="round" />
        <ellipse cx="8" cy="8" rx="3.5" ry="6.5" />
      </svg>
    ),
  },
  {
    href: '/activity',
    label: 'Activity',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M1 8h2.5l2-5 3 10 2-7 1.5 4H15" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

const TOOLS_NAV: NavItem[] = [
  {
    href: '/campaigns',
    label: 'Campaigns',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="1" y="2" width="14" height="3" rx="1" />
        <rect x="1" y="7" width="10" height="3" rx="1" />
        <rect x="1" y="12" width="7" height="3" rx="1" />
      </svg>
    ),
  },
  {
    href: '/analytics',
    label: 'Analytics',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M1 13l4-5 3 3 3-4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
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
    href: '/templates',
    label: 'Templates',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="1" y="1" width="14" height="10" rx="1.5" />
        <path d="M4 13h8M6 15h4" strokeLinecap="round" />
      </svg>
    ),
  },
];

const ADMIN_TOOLS_NAV: NavItem[] = [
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
        <path
          d="M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M3.4 12.6l.7-.7M11.9 4.1l.7-.7"
          strokeLinecap="round"
        />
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

const TOUR_TARGETS: Record<string, string> = {
  '/channels': 'channels',
  '/announcements': 'announcements',
  '/conversations': 'conversations',
};

function NavLink({ item, onClose }: { item: NavItem; onClose?: () => void }) {
  const pathname = usePathname();
  const isActive =
    item.href === '/dashboard' || item.href === '/settings' ? pathname === item.href : pathname.startsWith(item.href);

  return (
    <Link
      href={item.href}
      data-tour={TOUR_TARGETS[item.href]}
      className={`nav-item ${isActive ? 'active' : ''}`}
      {...(onClose ? { onClick: onClose } : {})}
    >
      {item.icon}
      {item.label}
    </Link>
  );
}

function UserBlock() {
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [userOrgRole, setUserOrgRole] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    auth
      .session()
      .then((s) => {
        if (s.user) setUser(s.user);
      })
      .catch(() => {});
    auth
      .me()
      .then((r) => setUserOrgRole(r.orgRole))
      .catch(() => setUserOrgRole(null));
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
    : '..';

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setMenuOpen((v) => !v)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '8px 12px',
          borderRadius: 6,
          cursor: 'pointer',
          background: menuOpen ? 'rgba(255,255,255,0.07)' : 'transparent',
          border: 'none',
          width: '100%',
          textAlign: 'left',
          transition: 'background 100ms',
        }}
        onMouseEnter={(e) => {
          if (!menuOpen) (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.06)';
        }}
        onMouseLeave={(e) => {
          if (!menuOpen) (e.currentTarget as HTMLElement).style.background = 'transparent';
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
        <div style={{ minWidth: 0, flex: 1 }}>
          {user ? (
            <>
              <p
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'rgba(255,255,255,0.85)',
                  margin: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.name}
              </p>
              <p
                style={{
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.35)',
                  margin: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.email}
              </p>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div
                className="skeleton"
                style={{ width: 80, height: 11, borderRadius: 3, background: 'rgba(255,255,255,0.08)' }}
              />
              <div
                className="skeleton"
                style={{ width: 120, height: 9, borderRadius: 3, background: 'rgba(255,255,255,0.05)' }}
              />
            </div>
          )}
        </div>
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          stroke="rgba(255,255,255,0.3)"
          strokeWidth="1.5"
          strokeLinecap="round"
          style={{ flexShrink: 0 }}
        >
          <path d={menuOpen ? 'M2 7l3-3 3 3' : 'M2 3l3 3 3-3'} />
        </svg>
      </button>

      {menuOpen && (
        <>
          {/* backdrop */}
          <div style={{ position: 'fixed', inset: 0, zIndex: 10 }} onClick={() => setMenuOpen(false)} />
          <div
            style={{
              position: 'absolute',
              bottom: '100%',
              left: 0,
              right: 0,
              marginBottom: 6,
              zIndex: 20,
              background: '#1A1B1F',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8,
              padding: 4,
              boxShadow: '0 -4px 20px rgba(0,0,0,0.4)',
            }}
          >
            {isAdminRole(userOrgRole) && (
              <>
                <Link
                  href="/settings"
                  onClick={() => setMenuOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 5,
                    fontSize: 13,
                    color: 'rgba(255,255,255,0.7)',
                    textDecoration: 'none',
                    transition: 'background 100ms, color 100ms',
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.07)';
                    (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.9)';
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.background = 'transparent';
                    (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.7)';
                  }}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <circle cx="8" cy="8" r="2.5" />
                    <path d="M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M3.4 12.6l.7-.7M11.9 4.1l.7-.7" />
                  </svg>
                  Settings
                </Link>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.07)', margin: '4px 0' }} />
              </>
            )}
            <button
              onClick={handleSignOut}
              disabled={signingOut}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 5,
                width: '100%',
                fontSize: 13,
                color: '#F87171',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 100ms',
                opacity: signingOut ? 0.5 : 1,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.background = 'rgba(239,68,68,0.1)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.background = 'transparent';
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 2H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3M11 11l3-3-3-3M14 8H6" />
              </svg>
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const AFTER_FIRST_CHANNEL = new Set(['/partners', '/segments']);

function useHasChannels(): boolean {
  const pathname = usePathname();
  const [hasChannels, setHasChannels] = useState(false);
  useEffect(() => {
    onboarding
      .status()
      .then((s) => setHasChannels(s.hasChannels ?? true))
      .catch(() => setHasChannels(true));
  }, [pathname]);
  return hasChannels;
}

export function SidebarNav({ onClose }: { onClose?: () => void }) {
  const { activeSpace, joinedSpaces, showSpaces, setActiveSpaceId } = useSpace();
  const hasChannels = useHasChannels();
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => setOrgRole(null));
  }, []);

  return (
    <aside
      className="flex flex-col shrink-0 h-full"
      style={{
        width: 'var(--sidebar-width)',
        minHeight: '100vh',
        background: '#0C0D10',
        borderRight: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      {/* Wordmark */}
      <div
        className="flex items-center justify-between px-4 h-14 shrink-0"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            style={{
              width: 22,
              height: 22,
              borderRadius: 5,
              background: '#C84000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 12 12"
              fill="none"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M1 3h10M1 6h7M1 9h4" />
            </svg>
          </div>
          <span style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(255,255,255,0.9)', letterSpacing: '-0.01em' }}>
            {APP_NAME}
          </span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            aria-label="Close navigation"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'rgba(255,255,255,0.4)',
              padding: 4,
              borderRadius: 4,
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        )}
      </div>

      {/* Compose button */}
      <div style={{ padding: '10px 12px 0' }}>
        <Link
          href="/announcements/new"
          data-tour="compose"
          {...(onClose ? { onClick: onClose } : {})}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            padding: '8px 12px',
            borderRadius: 6,
            width: '100%',
            background: '#C84000',
            color: '#fff',
            fontSize: 13,
            fontWeight: 600,
            textDecoration: 'none',
            transition: 'background 150ms',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = '#A33500';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background = '#C84000';
          }}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M6 1v10M1 6h10" />
          </svg>
          New announcement
        </Link>
      </div>

      {/* Space switcher */}
      {showSpaces && joinedSpaces.length > 0 && (
        <div style={{ padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <p
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: 'rgba(255,255,255,0.35)',
              margin: '0 0 4px',
              textTransform: 'uppercase',
            }}
          >
            Space
          </p>
          <select
            value={activeSpace?.id ?? ''}
            onChange={(e) => setActiveSpaceId(e.target.value)}
            style={{
              width: '100%',
              padding: '5px 8px',
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 600,
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.15)',
              cursor: 'pointer',
            }}
          >
            {joinedSpaces.map((s) => (
              <option key={s.id} value={s.id} style={{ background: '#1a1a1a' }}>
                {s.name}
              </option>
            ))}
          </select>
          <Link
            href="/spaces"
            style={{
              display: 'block',
              fontSize: 11,
              color: 'rgba(255,255,255,0.4)',
              marginTop: 4,
              textDecoration: 'none',
            }}
          >
            Browse spaces →
          </Link>
        </div>
      )}

      {/* Primary nav */}
      <nav className="flex flex-col p-3 flex-1 overflow-y-auto" style={{ gap: 0 }}>
        <span style={SECTION_LABEL_STYLE}>Workspace</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginBottom: 16 }}>
          {WORKSPACE_NAV.filter((item) => showSpaces || item.href !== '/spaces').map((item) => (
            <NavLink key={item.href} item={item} {...(onClose ? { onClose } : {})} />
          ))}
        </div>

        <span style={SECTION_LABEL_STYLE}>People</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginBottom: 16 }}>
          {PEOPLE_NAV.filter((item) => hasChannels || !AFTER_FIRST_CHANNEL.has(item.href)).map((item) => (
            <NavLink key={item.href} item={item} {...(onClose ? { onClose } : {})} />
          ))}
        </div>

        <span style={SECTION_LABEL_STYLE}>Tools</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {TOOLS_NAV.map((item) => (
            <NavLink key={item.href} item={item} {...(onClose ? { onClose } : {})} />
          ))}
          {isAdminRole(orgRole) &&
            ADMIN_TOOLS_NAV.map((item) => <NavLink key={item.href} item={item} {...(onClose ? { onClose } : {})} />)}
        </div>
      </nav>

      {/* Onboarding checklist */}
      <OnboardingChecklist />

      <HelpBlock />

      {/* User info at bottom */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '6px 4px 8px' }}>
        <UserBlock />
      </div>
    </aside>
  );
}

function HelpBlock() {
  return (
    <div data-tour="help" style={{ padding: '8px 12px 2px' }}>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event(START_TOUR_EVENT))}
        style={{
          background: 'none',
          border: 'none',
          padding: '4px 0',
          cursor: 'pointer',
          fontSize: 12,
          color: 'rgba(255,255,255,0.55)',
        }}
      >
        Help: take the tour
      </button>
    </div>
  );
}

function OnboardingChecklist() {
  const { activeSpaceId } = useSpace();
  const [status, setStatus] = useState<{
    channelConnected: boolean;
    testSent: boolean;
    teammateInvited: boolean;
    complete: boolean;
  } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [checklistOrgRole, setChecklistOrgRole] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    try {
      const d = localStorage.getItem('onboarding_checklist_dismissed');
      if (d === '1') {
        setDismissed(true);
        return;
      }
    } catch {
      /* ignore */
    }
    let stale = false;
    onboarding
      .status(activeSpaceId ?? undefined)
      .then((s) => {
        if (!stale) setStatus(s);
      })
      .catch(() => {});
    auth
      .me()
      .then((r) => setChecklistOrgRole(r.orgRole))
      .catch(() => setChecklistOrgRole(null));
    return () => {
      stale = true;
    };
  }, [activeSpaceId]);

  if (dismissed || !status || status.complete) return null;

  function dismiss() {
    try {
      localStorage.setItem('onboarding_checklist_dismissed', '1');
    } catch {
      /* ignore */
    }
    setDismissed(true);
  }

  const isAdmin = isAdminRole(checklistOrgRole);
  const steps = [
    ...(isAdmin ? [{ done: status.channelConnected, label: 'Connect a channel', href: '/settings/integrations' }] : []),
    { done: status.testSent, label: 'Add a test channel', href: '/channels' },
    ...(isAdmin ? [{ done: status.teammateInvited, label: 'Invite a teammate', href: '/settings/team' }] : []),
  ];

  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div
      data-tour="checklist"
      style={{
        margin: '8px 8px 0',
        padding: '10px 12px',
        borderRadius: 8,
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: 'rgba(255,255,255,0.5)',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          Setup ({doneCount}/{steps.length})
        </span>
        <button
          onClick={dismiss}
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(255,255,255,0.25)',
            cursor: 'pointer',
            fontSize: 14,
            lineHeight: 1,
            padding: '0 2px',
          }}
          title="Dismiss"
        >
          ×
        </button>
      </div>
      {steps.map((step) => (
        <Link
          key={step.href}
          href={step.href}
          style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', textDecoration: 'none' }}
        >
          <span
            style={{
              fontSize: 13,
              color: step.done ? '#4ADE80' : 'rgba(255,255,255,0.3)',
              lineHeight: 1,
              flexShrink: 0,
            }}
          >
            {step.done ? '✓' : '○'}
          </span>
          <span
            style={{
              fontSize: 12,
              color: step.done ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.65)',
              textDecoration: step.done ? 'line-through' : 'none',
            }}
          >
            {step.label}
          </span>
        </Link>
      ))}
    </div>
  );
}
