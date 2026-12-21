'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { DiscoveryBanner } from '../../../components/DiscoveryBanner';
import { PageContainer } from '../../../components/PageContainer';

const TABS = [
  { href: '/analytics/delivery', label: 'Delivery' },
  { href: '/analytics/acknowledgments', label: 'Confirmations' },
  { href: '/analytics/platforms', label: 'Platform Comparison' },
  { href: '/analytics/links', label: 'Link Clicks' },
];

export default function AnalyticsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <PageContainer>
      <DiscoveryBanner
        id="discovery-scheduled-reports"
        icon="📊"
        title="Get weekly reports in your inbox"
        description="Schedule PDF or CSV delivery reports sent automatically to your team — no login required."
        ctaLabel="Set up scheduled reports"
        ctaHref="/settings/scheduled-reports"
      />
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#0F0E0C', margin: '0 0 4px' }}>Analytics</h1>
        <p style={{ color: '#6B7280', fontSize: 14, margin: 0 }}>
          Delivery performance, confirmation rates, and engagement across all channels.
        </p>
      </div>

      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 2, borderBottom: '1px solid #E5E3DF', marginBottom: '1.5rem' }}>
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              style={{
                padding: '8px 16px',
                fontSize: 14,
                fontWeight: active ? 600 : 400,
                color: active ? '#C84000' : '#6B7280',
                textDecoration: 'none',
                borderBottom: active ? '2px solid #C84000' : '2px solid transparent',
                marginBottom: -1,
                transition: 'color 150ms',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {children}
    </PageContainer>
  );
}
