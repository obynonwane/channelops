'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

const PLAN_LABELS: Record<string, string> = {
  starter: 'Starter',
  pro: 'Pro',
  growth: 'Growth',
  scale: 'Scale',
};

const PLAN_FEATURES: Record<string, string[]> = {
  starter: ['20 channels', '3 seats', 'Approval workflow', '1 Space'],
  pro: ['75 channels', '10 seats', 'Approval workflow', '3 Spaces'],
  growth: ['250 channels', '25 seats', 'White-label subdomain', '10 Spaces', 'CRM sync'],
  scale: ['750 channels', '75 seats', 'SSO + SCIM', 'Unlimited Spaces', 'Agent triggers'],
};

interface SessionInfo {
  plan: string;
  period: 'monthly' | 'annual';
  amountCents: number;
}

function CheckoutConfirmInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const code = searchParams.get('session') ?? '';

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!code) {
      setExpired(true);
      setLoading(false);
      return;
    }
    fetch(`${BASE}/api/billing/checkout/session/${code}`, { credentials: 'include' })
      .then(async (r) => {
        if (r.status === 404) {
          setExpired(true);
          setLoading(false);
          return;
        }
        const data = (await r.json()) as SessionInfo;
        setSession(data);
        setLoading(false);
      })
      .catch(() => {
        setError('Failed to load checkout details');
        setLoading(false);
      });
  }, [code]);

  async function handleConfirm() {
    setConfirming(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/billing/checkout/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (data.success) {
        router.push('/settings/billing?checkout=success');
      } else {
        setError(data.error ?? 'Confirmation failed. Please try again.');
        setConfirming(false);
      }
    } catch {
      setError('Network error. Please try again.');
      setConfirming(false);
    }
  }

  const monthly = session
    ? session.period === 'annual'
      ? Math.round(session.amountCents / 12)
      : session.amountCents
    : 0;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F7F6F3',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <div style={{ width: '100%', maxWidth: 460 }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 32 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: '#C84000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 12 12"
              fill="none"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M1 3h10M1 6h7M1 9h4" />
            </svg>
          </div>
          <span style={{ fontSize: 18, fontWeight: 700, color: '#0F0E0C' }}>ChannelOps</span>
        </div>

        {loading && (
          <div
            style={{ background: '#fff', borderRadius: 16, padding: '40px 32px', textAlign: 'center', color: '#666' }}
          >
            Loading checkout…
          </div>
        )}

        {!loading && expired && (
          <div style={{ background: '#fff', borderRadius: 16, padding: '40px 32px', textAlign: 'center' }}>
            <p style={{ fontSize: 20, fontWeight: 700, color: '#0F0E0C', marginBottom: 8 }}>Session expired</p>
            <p style={{ fontSize: 14, color: '#666', marginBottom: 24 }}>
              This checkout link has expired. Please start over from the billing page.
            </p>
            <button
              onClick={() => router.push('/settings/billing')}
              style={{
                background: '#C84000',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '10px 20px',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Back to billing
            </button>
          </div>
        )}

        {!loading && !expired && session && (
          <div
            style={{
              background: '#fff',
              borderRadius: 16,
              boxShadow: '0 2px 24px rgba(0,0,0,0.08)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div style={{ background: '#0F0E0C', padding: '28px 32px' }}>
              <p
                style={{
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.5)',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  marginBottom: 6,
                }}
              >
                Subscribing to
              </p>
              <p style={{ fontSize: 26, fontWeight: 800, color: '#fff', marginBottom: 4 }}>
                {PLAN_LABELS[session.plan] ?? session.plan} plan
              </p>
              <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.6)' }}>
                {session.period === 'annual'
                  ? `$${(monthly / 100).toFixed(0)}/mo · billed $${(session.amountCents / 100).toFixed(0)} annually`
                  : `$${(session.amountCents / 100).toFixed(0)}/month`}
              </p>
            </div>

            <div style={{ padding: '28px 32px' }}>
              {/* Features */}
              <div style={{ marginBottom: 24 }}>
                {(PLAN_FEATURES[session.plan] ?? []).map((f) => (
                  <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <span style={{ color: '#16A34A', fontSize: 16 }}>✓</span>
                    <span style={{ fontSize: 14, color: '#333' }}>{f}</span>
                  </div>
                ))}
              </div>

              {/* Summary row */}
              <div
                style={{
                  background: '#F7F6F3',
                  borderRadius: 10,
                  padding: '14px 16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: 20,
                }}
              >
                <span style={{ fontSize: 14, color: '#555' }}>
                  {PLAN_LABELS[session.plan]} · {session.period === 'annual' ? 'Annual' : 'Monthly'}
                </span>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#0F0E0C' }}>
                  ${(session.amountCents / 100).toFixed(2)}
                </span>
              </div>

              <div
                style={{
                  background: '#ECFDF5',
                  border: '1px solid #BBF7D0',
                  borderRadius: 8,
                  padding: '10px 14px',
                  marginBottom: 20,
                  fontSize: 13,
                  color: '#15803D',
                }}
              >
                This is a simulated payment — no card details required.
              </div>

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

              {/* Actions */}
              <button
                onClick={handleConfirm}
                disabled={confirming}
                style={{
                  width: '100%',
                  background: '#C84000',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '14px',
                  fontSize: 16,
                  fontWeight: 700,
                  cursor: confirming ? 'not-allowed' : 'pointer',
                  opacity: confirming ? 0.7 : 1,
                  marginBottom: 12,
                }}
              >
                {confirming ? 'Activating subscription…' : 'Confirm subscription'}
              </button>

              <button
                onClick={() => router.push('/settings/billing?checkout=cancelled')}
                disabled={confirming}
                style={{
                  width: '100%',
                  background: 'none',
                  color: '#666',
                  border: '1px solid #e0e0e0',
                  borderRadius: 10,
                  padding: '12px',
                  fontSize: 14,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Cancel
              </button>

              <p style={{ fontSize: 12, color: '#999', textAlign: 'center', marginTop: 16 }}>
                You can cancel anytime from your billing settings.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CheckoutConfirmPage() {
  return (
    <Suspense>
      <CheckoutConfirmInner />
    </Suspense>
  );
}
