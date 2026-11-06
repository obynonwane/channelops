import Link from 'next/link';
import type { ReactNode } from 'react';
import { MegaNav } from './MegaNav';

const BG     = '#F7F6F3';
const SURF   = '#ECEAE4';
const BORDER = '#E0DDD7';
const INK    = '#0F0E0C';
const MED    = '#3D3B38';
const SUB    = '#6B6560';
const DIS    = '#A09A93';
const ACCENT = '#C84000';

const NAV_COLS = [
  {
    heading: 'Platform',
    links: [
      ['Pricing',    '/pricing'],
      ['Docs',       '/docs'],
      ['Status',     '/status'],
    ],
  },
  {
    heading: 'Channels',
    links: [
      ['Slack',           '/docs#slack'],
      ['Telegram',        '/docs#telegram'],
      ['Discord',         '/docs#discord'],
      ['WhatsApp',        '/docs#whatsapp'],
      ['Microsoft Teams', '/docs#teams'],
      ['Email',           '/docs#email'],
    ],
  },
  {
    heading: 'Security',
    links: [
      ['SSO / SAML',        '/docs#sso'],
      ['SCIM provisioning', '/docs#scim'],
      ['MFA enforcement',   '/docs#mfa'],
      ['Data residency',    '/docs#data-residency'],
      ['Audit logs',        '/docs#audit-logs'],
    ],
  },
  {
    heading: 'Company',
    links: [
      ['Privacy policy',   '/privacy'],
      ['Terms of service', '/terms'],
      ['Contact',          'mailto:hello@channelops.io'],
    ],
  },
];

const NAV_LINKS: [string, string][] = [
  ['Product',  '/'],
  ['Docs',     '/docs'],
  ['Status',   '/status'],
  ['Pricing',  '/pricing'],
];

export function PublicNav() {
  return (
    <nav style={{
      position: 'sticky', top: 0, zIndex: 100,
      background: 'rgba(247,246,243,0.95)', backdropFilter: 'blur(12px)',
      borderBottom: `1px solid ${BORDER}`,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 40px', height: 60,
      fontFamily: 'Inter, system-ui, sans-serif',
      gap: 24,
    }}>
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', flexShrink: 0 }}>
        <img src="/logo_orange.png" alt="" aria-hidden style={{ height: 22, width: 'auto', display: 'block' }}/>
        <span style={{ color: INK, fontWeight: 700, fontSize: 15, letterSpacing: '-0.02em' }}>
          ChannelOps
        </span>
      </Link>

      {/* Centre nav links */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flex: 1 }}>
        {NAV_LINKS.map(([label, href]) => (
          <Link key={label} href={href} style={{
            fontSize: 14, fontWeight: 500, color: MED,
            textDecoration: 'none', padding: '6px 12px', borderRadius: 6,
          }}>
            {label}
          </Link>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
        <Link href="/sign-in" style={{ fontSize: 14, color: MED, textDecoration: 'none', padding: '8px 14px' }}>
          Sign in
        </Link>
        <Link href="/sign-up" style={{
          fontSize: 13, fontWeight: 600, color: '#fff',
          background: ACCENT, borderRadius: 4,
          padding: '8px 16px', textDecoration: 'none',
        }}>
          Get started
        </Link>
      </div>
    </nav>
  );
}

export function PublicFooter() {
  return (
    <footer style={{
      background: SURF,
      borderTop: `1px solid ${BORDER}`,
      fontFamily: 'Inter, system-ui, sans-serif',
    }}>
      <style>{`.footer-social{color:${DIS};transition:color .15s}.footer-social:hover{color:${INK}}`}</style>
      <div style={{
        maxWidth: 1200, margin: '0 auto',
        padding: '72px 60px 56px',
        display: 'flex', gap: 80, flexWrap: 'wrap',
      }}>
        <div style={{ flex: '0 0 240px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
            <img src="/logo_orange.png" alt="" aria-hidden style={{ height: 26, width: 'auto' }}/>
            <span style={{ color: INK, fontWeight: 700, fontSize: 16, letterSpacing: '-0.02em' }}>ChannelOps</span>
          </Link>
          <p style={{ fontSize: 14, color: SUB, lineHeight: 1.65, margin: 0, maxWidth: 200 }}>
            Write once. Every channel. Every confirmation.
          </p>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <a href="https://twitter.com/channelops" target="_blank" rel="noopener noreferrer" aria-label="X / Twitter" className="footer-social">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z"/>
              </svg>
            </a>
            <a href="https://linkedin.com/company/channelops" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="footer-social">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065Zm1.782 13.019H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z"/>
              </svg>
            </a>
            <a href="https://github.com/channelops" target="_blank" rel="noopener noreferrer" aria-label="GitHub" className="footer-social">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>
              </svg>
            </a>
          </div>
        </div>

        <div style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(120px, 1fr))',
          gap: '0 48px',
        }}>
          {NAV_COLS.map(col => (
            <div key={col.heading}>
              <p style={{
                fontSize: 12, fontWeight: 700,
                letterSpacing: '0.07em', textTransform: 'uppercase',
                color: INK, margin: '0 0 18px',
              }}>
                {col.heading}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {col.links.map(([label, href]) => (
                  <a key={label} href={href} style={{ fontSize: 14, color: SUB, textDecoration: 'none', lineHeight: 1 }}>
                    {label}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${BORDER}` }}>
        <div style={{
          maxWidth: 1200, margin: '0 auto', padding: '22px 60px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexWrap: 'wrap', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
            <a href="/status" style={{ display: 'flex', alignItems: 'center', gap: 7, textDecoration: 'none' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#16A34A', flexShrink: 0 }}/>
              <span style={{ fontSize: 13, color: MED }}>All systems operational</span>
            </a>
            <p style={{ fontSize: 13, color: DIS, margin: 0 }}>
              © {new Date().getFullYear()} ChannelOps. All rights reserved.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            {([['Privacy policy', '/privacy'], ['Terms of service', '/terms']] as [string, string][]).map(([label, href]) => (
              <a key={label} href={href} style={{ fontSize: 13, color: SUB, textDecoration: 'none' }}>
                {label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div style={{ background: BG, minHeight: '100vh', display: 'flex', flexDirection: 'column', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <MegaNav/>
      <main style={{ flex: 1, paddingTop: 60 }}>
        {children}
      </main>
      <PublicFooter/>
    </div>
  );
}
