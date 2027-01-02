import type { ReactNode } from 'react';

const ICONS: Record<string, ReactNode> = {
  building: <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M3 21h18M8 8h2M8 12h2M8 16h2" />,
  user: <path d="M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />,
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  bot: (
    <path d="M12 8V4M8 4h8M5 10h14a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a1 1 0 0 1 1-1zM9 15h.01M15 15h.01" />
  ),
  check: <path d="M9 12l2 2 4-4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />,
  shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" />,
  key: <path d="M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h3v-2h2l2.1-2.1A4 4 0 0 1 15 7zM16 9h.01" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  mail: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  phone: <path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  card: <path d="M3 6h18v12H3zM3 10h18M7 15h3" />,
  bank: <path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18" />,
  inbox: <path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5" />,
  stop: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8" />,
  clock: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" />,
  gauge: <path d="M4 16a8 8 0 1 1 16 0M12 16l4-5" />,
  gear: (
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" />
  ),
  out: <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10" />,
};

function Icon({ name }: { name: string }) {
  return (
    <svg
      className="ui-side-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

type NavItem = { href: string; label: string; icon: string };
type NavGroup = { title: string; items: NavItem[] };

function buildNav(isSuper: boolean): NavGroup[] {
  const groups: (NavGroup | false)[] = [
    {
      title: 'Data',
      items: [
        { href: '/orgs', label: 'Organisations', icon: 'building' },
        { href: '/users', label: 'Users', icon: 'user' },
      ],
    },
    {
      title: 'Platform',
      items: [
        { href: '/feature-flags', label: 'Feature flags', icon: 'flag' },
        { href: '/bot-requests', label: 'Bot and app requests', icon: 'bot' },
        ...(isSuper ? [{ href: '/approval-queue', label: 'Approvals', icon: 'check' }] : []),
      ],
    },
    isSuper && {
      title: 'Access',
      items: [
        { href: '/admin-users', label: 'Admin team', icon: 'shield' },
        { href: '/sessions', label: 'Sessions', icon: 'key' },
      ],
    },
    {
      title: 'Reports',
      items: [
        { href: '/analytics', label: 'Analytics', icon: 'chart' },
        { href: '/deliverability', label: 'Email deliverability', icon: 'mail' },
        { href: '/whatsapp-link', label: 'WhatsApp phones', icon: 'phone' },
        { href: '/audit-log', label: 'Audit log', icon: 'list' },
      ],
    },
    isSuper && {
      title: 'System',
      items: [
        { href: '/credit-settings', label: 'Price and credits', icon: 'card' },
        { href: '/payment-providers', label: 'Payment providers', icon: 'bank' },
        { href: '/email-providers', label: 'Email providers', icon: 'inbox' },
        { href: '/inbound-rejections', label: 'Rejected replies', icon: 'stop' },
        { href: '/deliverability-settings', label: 'Email sending limits', icon: 'gauge' },
        { href: '/whatsapp-link/settings', label: 'WhatsApp phone limits', icon: 'clock' },
        { href: '/system-settings', label: 'Settings', icon: 'gear' },
      ],
    },
  ];
  return groups.filter((g): g is NavGroup => g !== false);
}

/** The exact page wins: /whatsapp-link/settings must not also light up /whatsapp-link. */
function activeHref(pathname: string, groups: NavGroup[]): string {
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  const matches = hrefs.filter((h) => pathname === h || pathname.startsWith(h + '/'));
  return matches.sort((a, b) => b.length - a.length)[0] ?? '';
}

export function Sidebar(p: { appName: string; pathname: string; isSuper: boolean; roleLabel: string }) {
  const groups = buildNav(p.isSuper);
  const active = activeHref(p.pathname, groups);
  return (
    <aside className="ui-side">
      <a href="/" className="ui-side-brand">
        <svg className="ui-side-logo" viewBox="0 0 100 100" aria-hidden="true">
          <g transform="translate(-147.287 -17.066) scale(0.9877)">
            <path
              d="M225.74 59.57 A29.73 29.73 0 1 1 204.19 43.33 L201.63 57.85 A14.98 14.98 0 1 0 212.48 66.04 Z"
              fill="#FFFFFF"
            />
            <circle cx="223.35" cy="40.31" r="6.84" fill="#FF5A3C" />
          </g>
        </svg>
        <span>
          <strong>{p.appName}</strong>
          <small>Admin</small>
        </span>
      </a>
      <nav className="ui-side-nav" aria-label="Admin">
        {groups.map((g) => (
          <div key={g.title} className="ui-side-group">
            <div className="ui-side-title">{g.title}</div>
            {g.items.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`ui-side-link${item.href === active ? ' active' : ''}`}
                aria-current={item.href === active ? 'page' : undefined}
              >
                <Icon name={item.icon} />
                {item.label}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="ui-side-foot">
        <div className="ui-side-who">
          <span className="ui-side-avatar">{p.roleLabel[0]}</span>
          <span>
            <strong>{p.roleLabel}</strong>
            <small>Signed in</small>
          </span>
        </div>
        <form action="/api/login" method="post">
          <input type="hidden" name="_action" value="logout" />
          <button type="submit" className="ui-side-link">
            <Icon name="out" />
            Sign out
          </button>
        </form>
      </div>
    </aside>
  );
}
