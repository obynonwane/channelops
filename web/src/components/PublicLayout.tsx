import Link from 'next/link';
import type { ReactNode } from 'react';
import { MegaNav } from './MegaNav';

const BG = '#F7F6F3';
const SURF = '#ECEAE4';
const BORDER = '#E0DDD7';
const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const ACCENT = '#C84000';

const NAV_COLS = [
  {
    heading: 'Platform',
    links: [
      ['Pricing', '/pricing'],
      ['Blog', '/blog'],
      ['Docs', '/docs'],
      ['Status', '/status'],
    ],
  },
  {
    heading: 'Channels',
    links: [
      ['Slack', '/docs#slack'],
      ['Telegram', '/docs#telegram'],
      ['Discord', '/docs#discord'],
      ['WhatsApp', '/docs#whatsapp'],
      ['Microsoft Teams', '/docs#teams'],
      ['Email', '/docs#email'],
    ],
  },
  {
    heading: 'Security',
    links: [
      ['SSO / SAML', '/docs#sso'],
      ['SCIM provisioning', '/docs#scim'],
      ['MFA enforcement', '/docs#mfa'],
      ['Data residency', '/docs#data-residency'],
      ['Audit logs', '/docs#audit-logs'],
    ],
  },
  {
    heading: 'Company',
    links: [
      ['Privacy policy', '/privacy'],
      ['Terms of service', '/terms'],
      ['Contact', '/contact'],
    ],
  },
];

const NAV_LINKS: [string, string][] = [
  ['Product', '/'],
  ['Docs', '/docs'],
  ['Status', '/status'],
  ['Pricing', '/pricing'],
];

export function PublicNav() {
  return (
    <nav
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'rgba(247,246,243,0.95)',
        backdropFilter: 'blur(12px)',
        borderBottom: `1px solid ${BORDER}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 40px',
        height: 60,
        fontFamily: 'Inter, system-ui, sans-serif',
        gap: 24,
      }}
    >
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', flexShrink: 0 }}>
        <img src="/logo_orange.png" alt="" aria-hidden style={{ height: 22, width: 'auto', display: 'block' }} />
        <span style={{ color: INK, fontWeight: 700, fontSize: 15, letterSpacing: '-0.02em' }}>ChannelOps</span>
      </Link>

      {/* Centre nav links */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flex: 1 }}>
        {NAV_LINKS.map(([label, href]) => (
          <Link
            key={label}
            href={href}
            style={{
              fontSize: 14,
              fontWeight: 500,
              color: MED,
              textDecoration: 'none',
              padding: '6px 12px',
              borderRadius: 6,
            }}
          >
            {label}
          </Link>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
        <Link href="/sign-in" style={{ fontSize: 14, color: MED, textDecoration: 'none', padding: '8px 14px' }}>
          Sign in
        </Link>
        <Link
          href="/sign-up"
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: '#fff',
            background: ACCENT,
            borderRadius: 4,
            padding: '8px 16px',
            textDecoration: 'none',
          }}
        >
          Get started
        </Link>
      </div>
    </nav>
  );
}

export function PublicFooter() {
  return (
    <footer
      style={{
        background: SURF,
        borderTop: `1px solid ${BORDER}`,
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <style>{`.footer-social{color:${DIS};transition:color .15s}.footer-social:hover{color:${INK}}`}</style>
      <div
        style={{
          maxWidth: 1200,
          margin: '0 auto',
          padding: '72px 60px 56px',
          display: 'flex',
          gap: 80,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: '0 0 240px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
            <img src="/logo_orange.png" alt="" aria-hidden style={{ height: 26, width: 'auto' }} />
            <span style={{ color: INK, fontWeight: 700, fontSize: 16, letterSpacing: '-0.02em' }}>ChannelOps</span>
          </Link>
          <p style={{ fontSize: 14, color: SUB, lineHeight: 1.65, margin: 0, maxWidth: 200 }}>
            Write once. Every channel. Every confirmation.
          </p>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <a
              href="https://twitter.com/channelops"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="X / Twitter"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
              </svg>
            </a>
            <a
              href="https://linkedin.com/company/channelops"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="LinkedIn"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065Zm1.782 13.019H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
              </svg>
            </a>
            <a
              href="https://reddit.com/r/channelops"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Reddit"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
              </svg>
            </a>
            <a
              href="https://slack.com/channelops"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Slack community"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
              </svg>
            </a>
            <a
              href="https://bsky.app/profile/channelops.io"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Bluesky"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.204-.659-.299-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8z" />
              </svg>
            </a>
            <a
              href="https://facebook.com/channelops"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
              </svg>
            </a>
            <a
              href="https://youtube.com/@channelops"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="YouTube"
              className="footer-social"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
            </a>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(120px, 1fr))',
            gap: '0 48px',
          }}
        >
          {NAV_COLS.map((col) => (
            <div key={col.heading}>
              <p
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: INK,
                  margin: '0 0 18px',
                }}
              >
                {col.heading}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {col.links.map(([label, href]) => (
                  <a
                    key={label}
                    href={href}
                    style={{ fontSize: 14, color: SUB, textDecoration: 'none', lineHeight: 1 }}
                  >
                    {label}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${BORDER}` }}>
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '22px 60px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
            <a href="/status" style={{ display: 'flex', alignItems: 'center', gap: 7, textDecoration: 'none' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#16A34A', flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: MED }}>All systems operational</span>
            </a>
            <p style={{ fontSize: 13, color: DIS, margin: 0 }}>
              © {new Date().getFullYear()} ChannelOps. All rights reserved.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            {(
              [
                ['Privacy policy', '/privacy'],
                ['Terms of service', '/terms'],
                ['Contact', '/contact'],
              ] as [string, string][]
            ).map(([label, href]) => (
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
    <div
      style={{
        background: BG,
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <MegaNav />
      <main style={{ flex: 1, paddingTop: 60 }}>{children}</main>
      <PublicFooter />
    </div>
  );
}
