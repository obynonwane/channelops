'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

interface BillingInfo {
  plan: string;
  status: string;
  trialEndsAt: string | null;
}

export function TrialBanner() {
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch(`${BASE}/api/billing`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: BillingInfo | null) => {
        if (data) setBilling(data);
      })
      .catch(() => null);
  }, []);

  if (dismissed || !billing) return null;

  // Only show for trial orgs with no active subscription
  const isActiveSub = billing.status === 'active' || billing.status === 'trialing';
  if (billing.plan !== 'trial' || isActiveSub) return null;

  const now = new Date();
  const trialEnd = billing.trialEndsAt ? new Date(billing.trialEndsAt) : null;
  const expired = trialEnd != null && trialEnd < now;
  const daysLeft = trialEnd
    ? Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
    : null;

  // Don't show banner if trial end date not yet set (legacy orgs) and not expired
  if (!trialEnd) return null;

  const urgent = expired || (daysLeft !== null && daysLeft <= 3);

  return (
    <div
      style={{
        background: expired ? '#7F1D1D' : urgent ? '#78350F' : '#1C1917',
        borderBottom: `1px solid ${expired ? '#991B1B' : urgent ? '#92400E' : 'rgba(255,255,255,0.08)'}`,
        padding: '8px 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 14 }}>{expired ? '⛔' : urgent ? '⚠️' : 'ℹ️'}</span>
        <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.9)' }}>
          {expired
            ? 'Your free trial has ended. Subscribe to continue sending.'
            : daysLeft === 0
              ? 'Your free trial ends today.'
              : daysLeft === 1
                ? '1 day left in your free trial.'
                : `${daysLeft} days left in your free trial.`}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          onClick={() => router.push('/settings/billing')}
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: '4px 12px',
            borderRadius: 5,
            border: 'none',
            cursor: 'pointer',
            background: '#C84000',
            color: '#fff',
          }}
        >
          {expired ? 'Subscribe now' : 'View plans'}
        </button>
        {!expired && (
          <button
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'rgba(255,255,255,0.4)',
              fontSize: 16,
              lineHeight: 1,
              padding: 2,
            }}
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
}
