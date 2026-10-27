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
  ['Pricing',  '/#pricing'],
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
