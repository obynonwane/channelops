'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface DiscoveryBannerProps {
  id: string;
  icon: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
}

export function DiscoveryBanner({ id, icon, title, description, ctaLabel, ctaHref }: DiscoveryBannerProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const dismissed = localStorage.getItem(`discovery_dismissed_${id}`);
      if (!dismissed) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, [id]);

  function dismiss() {
    try {
      localStorage.setItem(`discovery_dismissed_${id}`, '1');
    } catch {
      /* ignore */
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 14,
        padding: '14px 18px',
        borderRadius: 10,
        marginBottom: 20,
        background: 'color-mix(in srgb, var(--color-brand) 8%, var(--color-bg))',
        border: '1px solid color-mix(in srgb, var(--color-brand) 20%, transparent)',
      }}
    >
      <span style={{ fontSize: 22, flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{title}</p>
        <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--color-text-secondary)' }}>{description}</p>
      </div>
      <Link
        href={ctaHref}
        style={{
          flexShrink: 0,
          padding: '7px 14px',
          borderRadius: 7,
          fontSize: 13,
          fontWeight: 600,
          background: 'var(--color-brand-ink)',
          color: '#fff',
          textDecoration: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {ctaLabel}
      </Link>
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        style={{
          flexShrink: 0,
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--color-text-secondary)',
          fontSize: 18,
          lineHeight: 1,
          padding: 4,
        }}
      >
        ×
      </button>
    </div>
  );
}
