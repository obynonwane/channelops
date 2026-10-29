'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

type BillingInfo = {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  stripeConfigured: boolean;
};

const PLAN_LABELS: Record<string, { name: string; price: number; channels: number; seats: number }> = {
  trial:    { name: 'Trial',      price: 0,   channels: 5,   seats: 2  },
  starter:  { name: 'Starter',    price: 99,  channels: 20,  seats: 3  },
  pro:      { name: 'Pro',        price: 199, channels: 75,  seats: 10 },
  growth:   { name: 'Growth',     price: 399, channels: 250, seats: 25 },
  scale:    { name: 'Scale',      price: 799, channels: 750, seats: 75 },
  enterprise: { name: 'Enterprise', price: 0, channels: 0,  seats: 0  },
};

const UPGRADE_PLANS = ['starter', 'pro', 'growth', 'scale'] as const;

export default function BillingPage() {
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState<string | null>(null);
  const [showCancel, setShowCancel] = useState(false);
  const [period, setPeriod] = useState<'monthly' | 'annual'>('monthly');

  useEffect(() => {
    fetch('/api/billing', { credentials: 'include' })
      .then(r => r.json() as Promise<BillingInfo>)
      .then(data => { setBilling(data); setLoading(false); })
      .catch(() => { setError('Failed to load billing info'); setLoading(false); });
  }, []);

  async function handleUpgrade(plan: string) {
    setUpgrading(plan);
    try {
      const res = await fetch('/api/billing/checkout', {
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
      const res = await fetch('/api/billing/portal', {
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
    <div className="p-8 max-w-xl">
      <h1 className="text-2xl font-bold mb-2">Billing</h1>
      <p className="text-slate-400 text-sm mb-8">Manage your plan, payment method, and invoices.</p>

      {error && (
        <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#FCA5A5' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14, padding: '32px 0' }}>Loading billing info…</div>
      ) : (
        <>
          {/* Current plan */}
          <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
            <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Current plan</p>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 18, fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}>{planInfo?.name ?? billing?.plan}</span>
                  <span style={{
                    fontSize: 11, fontWeight: 600,
                    background: billing?.status === 'active' ? 'rgba(34,197,94,0.12)' : 'rgba(200,64,0,0.15)',
                    color: billing?.status === 'active' ? '#22C55E' : '#F97316',
                    padding: '2px 8px', borderRadius: 4,
                  }}>
                    {billing?.status ?? 'active'}
                  </span>
                </div>
                {planInfo && planInfo.price > 0 && (
                  <p style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
                    ${planInfo.price}<span style={{ fontSize: 14, fontWeight: 400, color: 'rgba(255,255,255,0.5)' }}>/month</span>
                  </p>
                )}
                {planInfo && (planInfo.channels > 0 || planInfo.seats > 0) && (
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    {[`${planInfo.channels} channels`, `${planInfo.seats} seats`].map(feat => (
                      <span key={feat} style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ color: '#22C55E', fontSize: 10 }}>✓</span> {feat}
                      </span>
                    ))}
                  </div>
                )}
                {billing?.cancelAtPeriodEnd && renewalDate && (
                  <p style={{ fontSize: 12, color: '#FCA5A5', marginTop: 8 }}>
                    Cancels on {renewalDate}
                  </p>
                )}
                {renewalDate && !billing?.cancelAtPeriodEnd && (
                  <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 8 }}>
                    Renews {renewalDate}
                  </p>
                )}
              </div>
              {billing?.stripeConfigured ? (
                <button
                  onClick={handleManageBilling}
                  style={{
                    fontSize: 12, fontWeight: 600, color: '#fff',
                    background: '#C84000', borderRadius: 6, padding: '8px 16px',
                    border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0,
                  }}
                >
                  Manage billing
                </button>
              ) : (
                <Link href="/pricing" style={{
                  fontSize: 12, fontWeight: 600, color: '#fff',
                  background: '#C84000', borderRadius: 6, padding: '8px 16px',
                  textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
                }}>
                  Upgrade plan
                </Link>
              )}
            </div>
          </div>

          {/* Upgrade options (when Stripe not configured or on trial) */}
          {(!billing?.stripeConfigured || billing.plan === 'trial') && (
            <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">Upgrade</p>
                {/* Monthly / Annual toggle */}
                <div style={{ display: 'flex', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, overflow: 'hidden' }}>
                  <button
                    onClick={() => setPeriod('monthly')}
                    style={{
                      padding: '4px 12px', fontSize: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                      background: period === 'monthly' ? '#C84000' : 'transparent',
                      color: period === 'monthly' ? '#fff' : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    Monthly
                  </button>
                  <button
                    onClick={() => setPeriod('annual')}
                    style={{
                      padding: '4px 12px', fontSize: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                      background: period === 'annual' ? '#C84000' : 'transparent',
                      color: period === 'annual' ? '#fff' : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    Annual <span style={{ color: '#4ADE80', fontWeight: 700 }}>−17%</span>
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {UPGRADE_PLANS.map(plan => {
                  const info = PLAN_LABELS[plan];
                  if (!info) return null;
                  const isCurrent = billing?.plan === plan;
                  const monthlyPrice = info.price;
                  const annualMonthly = Math.round(monthlyPrice * 10 / 12);
                  const displayPrice = period === 'annual' ? annualMonthly : monthlyPrice;
                  return (
                    <div key={plan} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <div>
                        <p style={{ fontSize: 13, fontWeight: 600, color: isCurrent ? '#22C55E' : 'rgba(255,255,255,0.8)' }}>
                          {info.name} {isCurrent && '(current)'}
                        </p>
                        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                          {period === 'annual' && monthlyPrice > 0 ? (
                            <>
                              <span style={{ textDecoration: 'line-through', marginRight: 4 }}>${monthlyPrice}</span>
                              ${displayPrice}/mo billed annually
                            </>
                          ) : (
                            <>${displayPrice}/mo</>
                          )}
                          {info.channels > 0 && ` · ${info.channels} channels · ${info.seats} seats`}
                        </p>
                      </div>
                      {!isCurrent && billing?.stripeConfigured && (
                        <button
                          onClick={() => handleUpgrade(plan)}
                          disabled={upgrading === plan}
                          style={{
                            fontSize: 12, fontWeight: 600, color: '#fff',
                            background: '#C84000', borderRadius: 6, padding: '6px 14px',
                            border: 'none', cursor: 'pointer', opacity: upgrading === plan ? 0.6 : 1,
                          }}
                        >
                          {upgrading === plan ? 'Redirecting…' : 'Select'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {!billing?.stripeConfigured && (
                <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', marginTop: 12 }}>
                  Stripe is not yet configured. Contact support to upgrade.
                </p>
              )}
            </div>
          )}

          {/* Billing history (Stripe portal handles this) */}
          {billing?.stripeConfigured && (
            <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Billing history</p>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>
                View and download invoices in the{' '}
                <button onClick={handleManageBilling} style={{ color: '#60A5FA', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, padding: 0 }}>
                  billing portal →
                </button>
              </p>
            </div>
          )}

          {/* Danger zone */}
          {billing?.stripeConfigured && !billing.cancelAtPeriodEnd && (
            <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid rgba(239,68,68,0.2)' }}>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Danger zone</p>
              {!showCancel ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.8)', marginBottom: 2 }}>Cancel plan</p>
                    <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>Manage cancellation in the Stripe billing portal.</p>
                  </div>
                  <button
                    onClick={handleManageBilling}
                    style={{
                      fontSize: 13, fontWeight: 500, color: '#EF4444', background: 'none',
                      border: '1px solid rgba(239,68,68,0.35)', borderRadius: 6,
                      padding: '7px 14px', cursor: 'pointer',
                    }}
                  >
                    Manage →
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
