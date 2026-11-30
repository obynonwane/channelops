'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type BillingInfo = {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  simulated: boolean;
  trialEndsAt: string | null;
};

type Invoice = {
  id: string;
  plan: string;
  period: string;
  amountCents: number;
  status: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
};

type EmailUsage = {
  used: number;
  cap: number;
  remaining: number;
  overageRatePerThousandCents: number;
};

const PLAN_LABELS: Record<string, { name: string; price: number; channels: number; seats: number }> = {
  trial: { name: 'Trial', price: 0, channels: 5, seats: 2 },
  starter: { name: 'Starter', price: 99, channels: 20, seats: 3 },
  pro: { name: 'Pro', price: 199, channels: 75, seats: 10 },
  growth: { name: 'Growth', price: 399, channels: 250, seats: 25 },
  scale: { name: 'Scale', price: 799, channels: 750, seats: 75 },
  enterprise: { name: 'Enterprise', price: 0, channels: 0, seats: 0 },
};

const UPGRADE_PLANS = ['starter', 'pro', 'growth', 'scale'] as const;

const card: React.CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 12,
  padding: '20px 24px',
  marginBottom: 16,
};

function BillingPageInner() {
  const searchParams = useSearchParams();
  const checkoutResult = searchParams.get('checkout');

  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [period, setPeriod] = useState<'monthly' | 'annual'>('monthly');
  const [success, setSuccess] = useState(checkoutResult === 'success');
  const [emailUsage, setEmailUsage] = useState<EmailUsage | null>(null);

  const loadBilling = useCallback(async () => {
    try {
      const [billingRes, invoicesRes, emailRes] = await Promise.all([
        fetch(`${BASE}/api/billing`, { credentials: 'include' }),
        fetch(`${BASE}/api/billing/invoices`, { credentials: 'include' }),
        fetch(`${BASE}/api/email-usage`, { credentials: 'include' }),
      ]);
      if (!billingRes.ok) throw new Error(`HTTP ${billingRes.status}`);
      const [billingData, invoicesData, emailData] = await Promise.all([
        billingRes.json() as Promise<BillingInfo>,
        invoicesRes.ok ? (invoicesRes.json() as Promise<{ invoices: Invoice[] }>) : Promise.resolve({ invoices: [] }),
        emailRes.ok ? (emailRes.json() as Promise<EmailUsage>) : Promise.resolve(null),
      ]);
      setBilling(billingData);
      setInvoices(invoicesData.invoices);
      setEmailUsage(emailData);
      setLoading(false);
    } catch {
      setError('Failed to load billing info');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  async function handleUpgrade(plan: string) {
    setUpgrading(plan);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/billing/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ plan, period }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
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

  async function handleCancel() {
    setCancelling(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/billing/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (data.success) {
        setShowCancelConfirm(false);
        setSuccess(false);
        await loadBilling();
      } else {
        setError(data.error ?? 'Cancellation failed');
      }
    } catch {
      setError('Cancellation failed');
    } finally {
      setCancelling(false);
    }
  }

  const planInfo = PLAN_LABELS[billing?.plan ?? 'trial'];
  const renewalDate = billing?.currentPeriodEnd
    ? new Date(billing.currentPeriodEnd).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : null;
  const trialEndDate = billing?.trialEndsAt ? new Date(billing.trialEndsAt) : null;
  const trialExpired = trialEndDate != null && trialEndDate < new Date();
  const trialDaysLeft = trialEndDate
    ? Math.max(0, Math.ceil((trialEndDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : null;
  const isActiveSub = billing?.status === 'active' || billing?.status === 'trialing';
  const hasPaidPlan = billing?.plan && billing.plan !== 'trial';

  return (
    <div style={{ maxWidth: 600 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>Billing</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Manage your plan and view payment history.</p>
      </div>

      {success && (
        <div
          style={{
            background: '#ECFDF5',
            border: '1px solid #BBF7D0',
            borderRadius: 8,
            padding: '12px 16px',
            marginBottom: 16,
            fontSize: 14,
            color: '#15803D',
            display: 'flex',
            gap: 8,
          }}
        >
          <span>✓</span>
          <span>Subscription activated. Your plan is now live.</span>
        </div>
      )}

      {checkoutResult === 'cancelled' && !success && (
        <div
          style={{
            background: '#FEF9C3',
            border: '1px solid #FEF08A',
            borderRadius: 8,
            padding: '12px 16px',
            marginBottom: 16,
            fontSize: 14,
            color: '#854D0E',
          }}
        >
          Checkout cancelled. No changes were made.
        </div>
      )}

      {error && (
        <div
          style={{
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            fontSize: 13,
            color: '#DC2626',
          }}
        >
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
            <p
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: 'var(--color-text-secondary)',
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                marginBottom: 16,
              }}
            >
              Current plan
            </p>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)' }}>
                    {planInfo?.name ?? billing?.plan}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      background: isActiveSub ? '#DCFCE7' : '#FEF3C7',
                      color: isActiveSub ? '#15803D' : '#B45309',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    {isActiveSub ? 'active' : billing?.plan === 'trial' ? 'trial' : (billing?.status ?? 'trial')}
                  </span>
                </div>
                {planInfo && planInfo.price > 0 && (
                  <p style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>
                    ${planInfo.price}
                    <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--color-text-secondary)' }}>/month</span>
                  </p>
                )}
                {planInfo && (planInfo.channels > 0 || planInfo.seats > 0) && (
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    {[`${planInfo.channels} channels`, `${planInfo.seats} seats`].map((feat) => (
                      <span
                        key={feat}
                        style={{
                          fontSize: 12,
                          color: 'var(--color-text-secondary)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <span style={{ color: '#16A34A', fontSize: 10 }}>✓</span> {feat}
                      </span>
                    ))}
                  </div>
                )}
                {renewalDate && !billing?.cancelAtPeriodEnd && (
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 8 }}>
                    Renews {renewalDate}
                  </p>
                )}
                {billing?.cancelAtPeriodEnd && renewalDate && (
                  <p style={{ fontSize: 12, color: '#DC2626', marginTop: 8 }}>Cancels on {renewalDate}</p>
                )}
                {billing?.plan === 'trial' && !isActiveSub && trialEndDate && (
                  <p
                    style={{
                      fontSize: 12,
                      marginTop: 8,
                      color: trialExpired
                        ? '#DC2626'
                        : trialDaysLeft !== null && trialDaysLeft <= 3
                          ? '#D97706'
                          : 'var(--color-text-secondary)',
                    }}
                  >
                    {trialExpired
                      ? 'Trial ended — subscribe to restore access.'
                      : trialDaysLeft === 0
                        ? 'Trial ends today.'
                        : trialDaysLeft === 1
                          ? '1 day left in your trial.'
                          : `${trialDaysLeft} days left in your trial.`}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Email usage meter */}
          {emailUsage && (
            <div style={card}>
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--color-text-secondary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  marginBottom: 14,
                }}
              >
                Email sends this month
              </p>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}
              >
                <span style={{ fontSize: 13, color: 'var(--color-text)' }}>
                  {emailUsage.used.toLocaleString()} / {emailUsage.cap.toLocaleString()} sends used
                </span>
                <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  {Math.round((emailUsage.used / Math.max(emailUsage.cap, 1)) * 100)}%
                </span>
              </div>
              <div
                style={{
                  height: 6,
                  background: 'var(--color-border)',
                  borderRadius: 3,
                  overflow: 'hidden',
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, Math.round((emailUsage.used / Math.max(emailUsage.cap, 1)) * 100))}%`,
                    background:
                      emailUsage.used >= emailUsage.cap
                        ? '#DC2626'
                        : emailUsage.used / emailUsage.cap > 0.8
                          ? '#D97706'
                          : 'var(--color-brand)',
                    borderRadius: 3,
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {emailUsage.remaining.toLocaleString()} sends remaining
                {emailUsage.used >= emailUsage.cap && (
                  <span style={{ color: '#DC2626', marginLeft: 6 }}>
                    · Overage at ${(emailUsage.overageRatePerThousandCents / 100).toFixed(2)}/1,000
                  </span>
                )}
              </p>
            </div>
          )}

          {/* Upgrade / plan selection */}
          {!hasPaidPlan && (
            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <p
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                  }}
                >
                  Choose a plan
                </p>
                <div
                  style={{
                    display: 'flex',
                    border: '1px solid var(--color-border)',
                    borderRadius: 6,
                    overflow: 'hidden',
                  }}
                >
                  {(['monthly', 'annual'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPeriod(p)}
                      style={{
                        padding: '4px 12px',
                        fontSize: 12,
                        border: 'none',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        background: period === p ? 'var(--color-brand)' : 'transparent',
                        color: period === p ? '#fff' : 'var(--color-text-secondary)',
                      }}
                    >
                      {p === 'annual' ? (
                        <>
                          Annual <span style={{ color: '#16A34A', fontWeight: 700 }}>−17%</span>
                        </>
                      ) : (
                        'Monthly'
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {UPGRADE_PLANS.map((plan) => {
                  const info = PLAN_LABELS[plan];
                  if (!info) return null;
                  const annualMonthly = Math.round((info.price * 10) / 12);
                  const displayPrice = period === 'annual' ? annualMonthly : info.price;
                  return (
                    <div
                      key={plan}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 0',
                        borderTop: '1px solid var(--color-border)',
                      }}
                    >
                      <div>
                        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{info.name}</p>
                        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                          {period === 'annual' && info.price > 0 ? (
                            <>
                              <span style={{ textDecoration: 'line-through', marginRight: 4 }}>${info.price}</span>$
                              {displayPrice}/mo billed annually
                            </>
                          ) : (
                            <>${displayPrice}/mo</>
                          )}
                          {info.channels > 0 && ` · ${info.channels} channels · ${info.seats} seats`}
                        </p>
                      </div>
                      <button
                        onClick={() => handleUpgrade(plan)}
                        disabled={upgrading === plan}
                        className="btn btn-primary"
                        style={{ fontSize: 12, padding: '6px 14px', opacity: upgrading === plan ? 0.6 : 1 }}
                      >
                        {upgrading === plan ? 'Loading…' : 'Select'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Change plan (for paid subscribers) */}
          {hasPaidPlan && (
            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <p
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                  }}
                >
                  Change plan
                </p>
                <div
                  style={{
                    display: 'flex',
                    border: '1px solid var(--color-border)',
                    borderRadius: 6,
                    overflow: 'hidden',
                  }}
                >
                  {(['monthly', 'annual'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPeriod(p)}
                      style={{
                        padding: '4px 12px',
                        fontSize: 12,
                        border: 'none',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        background: period === p ? 'var(--color-brand)' : 'transparent',
                        color: period === p ? '#fff' : 'var(--color-text-secondary)',
                      }}
                    >
                      {p === 'annual' ? (
                        <>
                          Annual <span style={{ color: '#16A34A', fontWeight: 700 }}>−17%</span>
                        </>
                      ) : (
                        'Monthly'
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {UPGRADE_PLANS.map((plan) => {
                  const info = PLAN_LABELS[plan];
                  if (!info) return null;
                  const isCurrent = billing?.plan === plan;
                  const annualMonthly = Math.round((info.price * 10) / 12);
                  const displayPrice = period === 'annual' ? annualMonthly : info.price;
                  return (
                    <div
                      key={plan}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 0',
                        borderTop: '1px solid var(--color-border)',
                      }}
                    >
                      <div>
                        <p
                          style={{ fontSize: 13, fontWeight: 600, color: isCurrent ? '#15803D' : 'var(--color-text)' }}
                        >
                          {info.name} {isCurrent && <span style={{ fontSize: 11, color: '#15803D' }}>(current)</span>}
                        </p>
                        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                          {period === 'annual' && info.price > 0 ? (
                            <>
                              <span style={{ textDecoration: 'line-through', marginRight: 4 }}>${info.price}</span>$
                              {displayPrice}/mo billed annually
                            </>
                          ) : (
                            <>${displayPrice}/mo</>
                          )}
                          {info.channels > 0 && ` · ${info.channels} channels · ${info.seats} seats`}
                        </p>
                      </div>
                      {!isCurrent && (
                        <button
                          onClick={() => handleUpgrade(plan)}
                          disabled={upgrading === plan}
                          className="btn btn-primary"
                          style={{ fontSize: 12, padding: '6px 14px', opacity: upgrading === plan ? 0.6 : 1 }}
                        >
                          {upgrading === plan ? 'Loading…' : 'Switch'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Payment history */}
          {invoices.length > 0 && (
            <div style={card}>
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--color-text-secondary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  marginBottom: 12,
                }}
              >
                Payment history
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 0',
                      borderTop: '1px solid var(--color-border)',
                    }}
                  >
                    <div>
                      <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>
                        {PLAN_LABELS[inv.plan]?.name ?? inv.plan} · {inv.period === 'annual' ? 'Annual' : 'Monthly'}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                        {new Date(inv.createdAt).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                        {' · '}
                        <span style={{ color: inv.status === 'paid' ? '#15803D' : '#DC2626' }}>
                          {inv.status === 'paid' ? 'Paid' : inv.status}
                        </span>
                      </p>
                    </div>
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>
                      ${(inv.amountCents / 100).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cancel subscription */}
          {hasPaidPlan && (
            <div style={{ ...card, borderColor: '#FECACA' }}>
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--color-text-secondary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  marginBottom: 12,
                }}
              >
                Danger zone
              </p>
              {!showCancelConfirm ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)', marginBottom: 2 }}>
                      Cancel subscription
                    </p>
                    <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                      Revert to the free trial immediately.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowCancelConfirm(true)}
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: '#DC2626',
                      background: 'none',
                      border: '1px solid #FECACA',
                      borderRadius: 6,
                      padding: '7px 14px',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel plan
                  </button>
                </div>
              ) : (
                <div>
                  <p style={{ fontSize: 13, color: 'var(--color-text)', marginBottom: 14 }}>
                    Are you sure? Your plan will revert to Trial immediately and sending will be paused if your trial
                    has ended.
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={handleCancel}
                      disabled={cancelling}
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: '#fff',
                        background: '#DC2626',
                        border: 'none',
                        borderRadius: 6,
                        padding: '8px 16px',
                        cursor: 'pointer',
                        opacity: cancelling ? 0.7 : 1,
                      }}
                    >
                      {cancelling ? 'Cancelling…' : 'Yes, cancel plan'}
                    </button>
                    <button
                      onClick={() => setShowCancelConfirm(false)}
                      disabled={cancelling}
                      style={{
                        fontSize: 13,
                        color: 'var(--color-text-secondary)',
                        background: 'none',
                        border: '1px solid var(--color-border)',
                        borderRadius: 6,
                        padding: '8px 16px',
                        cursor: 'pointer',
                      }}
                    >
                      Keep plan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense>
      <BillingPageInner />
    </Suspense>
  );
}
