'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type BillingInfo = {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  stripeConfigured: boolean;
};

const PLAN_LABELS: Record<string, { name: string; price: number; channels: number; seats: number }> = {
  trial:      { name: 'Trial',      price: 0,   channels: 5,   seats: 2  },
  starter:    { name: 'Starter',    price: 99,  channels: 20,  seats: 3  },
  pro:        { name: 'Pro',        price: 199, channels: 75,  seats: 10 },
  growth:     { name: 'Growth',     price: 399, channels: 250, seats: 25 },
  scale:      { name: 'Scale',      price: 799, channels: 750, seats: 75 },
  enterprise: { name: 'Enterprise', price: 0,   channels: 0,   seats: 0  },
};

const UPGRADE_PLANS = ['starter', 'pro', 'growth', 'scale'] as const;

const card: React.CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 12,
  padding: '20px 24px',
  marginBottom: 16,
};

export default function BillingPage() {
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState<string | null>(null);
  const [period, setPeriod] = useState<'monthly' | 'annual'>('monthly');

  useEffect(() => {
    fetch(`${BASE}/api/billing`, { credentials: 'include' })
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<BillingInfo>;
      })
      .then(data => { setBilling(data); setLoading(false); })
      .catch(() => { setError('Failed to load billing info'); setLoading(false); });
  }, []);

  async function handleUpgrade(plan: string) {
    setUpgrading(plan);
    try {
      const res = await fetch(`${BASE}/api/billing/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ plan, period }),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (data.url) {
        window.location.href = data.url;
      } else {
        setError(data.error ?? 'Failed to start checkout');
        setUpgrading(null);
      }
    } catch {
      setError('Failed to start checkout');
      setUpgrading(null);
    }
  }

  async function handleManageBilling() {
    try {
      const res = await fetch(`${BASE}/api/billing/portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (data.url) {
        window.location.href = data.url;
      } else {
        setError(data.error ?? 'Failed to open billing portal');
      }
    } catch {
      setError('Failed to open billing portal');
    }
  }

  const planInfo = PLAN_LABELS[billing?.plan ?? 'trial'];
  const renewalDate = billing?.currentPeriodEnd
    ? new Date(billing.currentPeriodEnd).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : null;

  return (
    <div style={{ padding: '32px 40px', maxWidth: 600 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>Billing</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Manage your plan, payment method, and invoices.</p>
      </div>

      {error && (
        <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#DC2626' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={card}>
          <div className="skeleton" style={{ width: 120, height: 14, marginBottom: 8 }} />
          <div className="skeleton" style={{ width: 200, height: 24, marginBottom: 6 }} />
          <div className="skeleton" style={{ width: 160, height: 12 }} />
        </div>
      ) : (
        <>
          {/* Current plan */}
          <div style={card}>
            <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 16 }}>
              Current plan
            </p>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)' }}>{planInfo?.name ?? billing?.plan}</span>
                  <span style={{
                    fontSize: 11, fontWeight: 600,
                    background: billing?.status === 'active' ? '#DCFCE7' : '#FEF3C7',
                    color: billing?.status === 'active' ? '#15803D' : '#B45309',
                    padding: '2px 8px', borderRadius: 4,
                  }}>
                    {billing?.status ?? 'active'}
                  </span>
                </div>
                {planInfo && planInfo.price > 0 && (
                  <p style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>
                    ${planInfo.price}<span style={{ fontSize: 14, fontWeight: 400, color: 'var(--color-text-secondary)' }}>/month</span>
                  </p>
                )}
                {planInfo && (planInfo.channels > 0 || planInfo.seats > 0) && (
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    {[`${planInfo.channels} channels`, `${planInfo.seats} seats`].map(feat => (
                      <span key={feat} style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ color: '#16A34A', fontSize: 10 }}>✓</span> {feat}
                      </span>
                    ))}
                  </div>
                )}
                {billing?.cancelAtPeriodEnd && renewalDate && (
                  <p style={{ fontSize: 12, color: '#DC2626', marginTop: 8 }}>Cancels on {renewalDate}</p>
                )}
                {renewalDate && !billing?.cancelAtPeriodEnd && (
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 8 }}>Renews {renewalDate}</p>
                )}
              </div>
              {billing?.stripeConfigured ? (
                <button
                  onClick={handleManageBilling}
                  className="btn btn-primary"
                  style={{ fontSize: 12, padding: '8px 16px', whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  Manage billing
                </button>
              ) : (
                <Link href="/pricing" className="btn btn-primary" style={{ fontSize: 12, padding: '8px 16px', whiteSpace: 'nowrap', flexShrink: 0, textDecoration: 'none' }}>
                  Upgrade plan
                </Link>
              )}
            </div>
          </div>

          {/* Upgrade options */}
          {(!billing?.stripeConfigured || billing.plan === 'trial') && (
            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Upgrade</p>
                <div style={{ display: 'flex', border: '1px solid var(--color-border)', borderRadius: 6, overflow: 'hidden' }}>
                  {(['monthly', 'annual'] as const).map(p => (
                    <button key={p} onClick={() => setPeriod(p)} style={{
                      padding: '4px 12px', fontSize: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                      background: period === p ? 'var(--color-brand)' : 'transparent',
                      color: period === p ? '#fff' : 'var(--color-text-secondary)',
                    }}>
                      {p === 'annual' ? <>Annual <span style={{ color: '#16A34A', fontWeight: 700 }}>−17%</span></> : 'Monthly'}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {UPGRADE_PLANS.map(plan => {
                  const info = PLAN_LABELS[plan];
                  if (!info) return null;
                  const isCurrent = billing?.plan === plan;
                  const annualMonthly = Math.round(info.price * 10 / 12);
                  const displayPrice = period === 'annual' ? annualMonthly : info.price;
                  return (
                    <div key={plan} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderTop: '1px solid var(--color-border)' }}>
                      <div>
                        <p style={{ fontSize: 13, fontWeight: 600, color: isCurrent ? '#15803D' : 'var(--color-text)' }}>
                          {info.name} {isCurrent && <span style={{ fontSize: 11, color: '#15803D' }}>(current)</span>}
                        </p>
                        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                          {period === 'annual' && info.price > 0 ? (
                            <><span style={{ textDecoration: 'line-through', marginRight: 4 }}>${info.price}</span>${displayPrice}/mo billed annually</>
                          ) : (
                            <>${displayPrice}/mo</>
                          )}
                          {info.channels > 0 && ` · ${info.channels} channels · ${info.seats} seats`}
                        </p>
                      </div>
                      {!isCurrent && billing?.stripeConfigured && (
                        <button onClick={() => handleUpgrade(plan)} disabled={upgrading === plan} className="btn btn-primary" style={{ fontSize: 12, padding: '6px 14px', opacity: upgrading === plan ? 0.6 : 1 }}>
                          {upgrading === plan ? 'Redirecting…' : 'Select'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {!billing?.stripeConfigured && (
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 12 }}>
                  Stripe is not configured yet. Contact support to upgrade.
                </p>
              )}
            </div>
          )}

          {/* Billing history */}
          {billing?.stripeConfigured && (
            <div style={card}>
              <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>Billing history</p>
              <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                View and download invoices in the{' '}
                <button onClick={handleManageBilling} style={{ color: 'var(--color-brand)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, padding: 0, fontFamily: 'inherit' }}>
                  billing portal →
                </button>
              </p>
            </div>
          )}

          {/* Danger zone */}
          {billing?.stripeConfigured && !billing.cancelAtPeriodEnd && (
            <div style={{ ...card, borderColor: '#FECACA' }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>Danger zone</p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)', marginBottom: 2 }}>Cancel plan</p>
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Manage cancellation in the Stripe billing portal.</p>
                </div>
                <button onClick={handleManageBilling} style={{ fontSize: 13, fontWeight: 500, color: '#DC2626', background: 'none', border: '1px solid #FECACA', borderRadius: 6, padding: '7px 14px', cursor: 'pointer' }}>
                  Manage →
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
