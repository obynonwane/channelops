'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { money, type PublicPricing } from '../../../../lib/billing-format';
import { subscriptionApi, type BillingSummary, type CustomerInvoice } from '../../../../lib/billing-api';
import { fmtDate } from '../../../../lib/fmt';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

const card: React.CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 12,
  padding: '20px 24px',
  marginBottom: 16,
};

const button: React.CSSProperties = {
  background: 'var(--color-accent)',
  color: '#fff',
  border: 'none',
  borderRadius: 8,
  padding: '9px 18px',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
};

const quietButton: React.CSSProperties = {
  ...button,
  background: 'transparent',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
};

const INVOICE_KIND: Record<string, string> = {
  signup: 'First payment',
  renewal: 'Renewal',
  seat_added: 'Extra seats',
};

const INVOICE_STATUS: Record<string, string> = {
  paid: 'Paid',
  open: 'Waiting for payment',
  failed: 'Did not go through',
  refunded: 'Refunded',
};

function Notice({ tone, children }: { tone: 'warn' | 'info'; children: React.ReactNode }) {
  return (
    <div
      role="status"
      style={{
        ...card,
        borderColor: tone === 'warn' ? 'var(--color-error)' : 'var(--color-border)',
        color: 'var(--color-text)',
      }}
    >
      {children}
    </div>
  );
}

function Banner({ summary, busy, onPay, onResume }: BannerProps) {
  const { state } = summary;
  const end = summary.subscription ? fmtDate(summary.subscription.periodEnd) : '';
  if (state === 'read_only') {
    return (
      <Notice tone="warn">
        <p style={{ margin: '0 0 12px' }}>
          Sending is paused. Your team can still sign in, look around and export. Scheduled messages go out within an
          hour after payment.
        </p>
        {summary.canPay && summary.subscription?.status === 'active' && (
          <button style={button} disabled={busy} onClick={onPay}>
            Pay now
          </button>
        )}
      </Notice>
    );
  }
  if (state === 'payment_failed') {
    return (
      <Notice tone="warn">
        <p style={{ margin: '0 0 12px' }}>
          Your last payment did not go through. We will try again, and you can pay now to keep sending.
        </p>
        <button style={button} disabled={busy} onClick={onPay}>
          Pay now
        </button>
      </Notice>
    );
  }
  if (state === 'cancelling') {
    return (
      <Notice tone="info">
        <p style={{ margin: '0 0 12px' }}>Your subscription ends on {end}. After that, sending stops.</p>
        <button style={quietButton} disabled={busy} onClick={onResume}>
          Keep my subscription
        </button>
      </Notice>
    );
  }
  if (state === 'canceled') {
    return <Notice tone="warn">Your subscription has ended, so sending is paused. Start a new one below.</Notice>;
  }
  if (state === 'trial' && summary.trialEndsAt) {
    return <Notice tone="info">Your free trial ends on {fmtDate(summary.trialEndsAt)}.</Notice>;
  }
  return null;
}

type BannerProps = { summary: BillingSummary; busy: boolean; onPay: () => void; onResume: () => void };

function Plan({ summary }: { summary: BillingSummary }) {
  const sub = summary.subscription;
  if (!sub || sub.status !== 'active') return null;
  return (
    <div style={card}>
      <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Your plan</h2>
      <p style={{ margin: '0 0 4px' }}>
        {summary.seats} {summary.seats === 1 ? 'seat' : 'seats'} at {money(sub.unitPriceCents)} each, billed{' '}
        {sub.interval === 'year' ? 'yearly' : 'monthly'}.
      </p>
      {summary.nextChargeCents !== null && (
        <p style={{ margin: '0 0 4px' }}>
          Next payment: {money(summary.nextChargeCents)} on {fmtDate(sub.periodEnd)}.
        </p>
      )}
      <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: 13 }}>
        {summary.hasSavedMethod ? 'A card is saved for renewals.' : 'No card is saved yet.'}
      </p>
    </div>
  );
}

function Subscribe({ summary, pricing, busy, onStart }: SubscribeProps) {
  if (summary.state !== 'trial' && summary.state !== 'canceled') return null;
  if (!summary.canPay) {
    return <div style={card}>Payments are not open yet. Please ask ChannelOps support.</div>;
  }
  const seats = Math.max(1, summary.seats);
  return (
    <div style={card}>
      <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Choose how to pay</h2>
      <p style={{ margin: '0 0 16px', color: 'var(--color-text-secondary)', fontSize: 14 }}>
        {seats} {seats === 1 ? 'seat' : 'seats'}. You pay for the people who can sign in.
      </p>
      {pricing && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button style={button} disabled={busy} onClick={() => onStart('month')}>
            Monthly: {money(pricing.monthlyCents * seats)}
          </button>
          <button style={button} disabled={busy} onClick={() => onStart('year')}>
            Yearly: {money(pricing.annualCents * seats)}
          </button>
        </div>
      )}
    </div>
  );
}

type SubscribeProps = {
  summary: BillingSummary;
  pricing: PublicPricing | null;
  busy: boolean;
  onStart: (interval: 'month' | 'year') => void;
};

function Invoices({ invoices }: { invoices: CustomerInvoice[] }) {
  if (invoices.length === 0) return null;
  return (
    <div style={card}>
      <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Payments</h2>
      {invoices.map((i) => (
        <div
          key={i.id}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '8px 0',
            borderTop: '1px solid var(--color-border)',
            fontSize: 14,
          }}
        >
          <span>
            {fmtDate(i.createdAt)}: {INVOICE_KIND[i.kind] ?? i.kind}
          </span>
          <span>
            {money(i.amountCents)} · {INVOICE_STATUS[i.status] ?? i.status}
          </span>
        </div>
      ))}
    </div>
  );
}

function BillingPageInner() {
  const searchParams = useSearchParams();
  const returned = searchParams.has('tx_ref') || searchParams.has('status');
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [invoices, setInvoices] = useState<CustomerInvoice[]>([]);
  const [pricing, setPricing] = useState<PublicPricing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, i] = await Promise.all([subscriptionApi.summary(), subscriptionApi.invoices()]);
      setSummary(s);
      setInvoices(i.invoices);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Billing could not be loaded.');
    }
  }, []);

  useEffect(() => {
    void load();
    fetch(`${BASE}/api/pricing`)
      .then((r) => (r.ok ? (r.json() as Promise<PublicPricing>) : null))
      .then(setPricing)
      .catch(() => null);
  }, [load]);

  useEffect(() => {
    if (!returned) return;
    const timer = setInterval(() => void load(), 4000);
    const stop = setTimeout(() => clearInterval(timer), 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [returned, load]);

  async function run(action: () => Promise<{ url: string } | { ok: boolean }>) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if ('url' in result) window.location.href = result.url;
      else await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  if (error && !summary) return <p style={{ padding: 24 }}>{error}</p>;
  if (!summary) return <p style={{ padding: 24 }}>Loading…</p>;

  const active = summary.subscription?.status === 'active';
  return (
    <div style={{ maxWidth: 720, padding: 24 }}>
      <h1 style={{ fontSize: 24, margin: '0 0 20px' }}>Billing</h1>
      {returned && summary.state === 'trial' && (
        <Notice tone="info">Thank you. We are confirming your payment. This page updates in a moment.</Notice>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
      <Banner
        summary={summary}
        busy={busy}
        onPay={() => void run(subscriptionApi.pay)}
        onResume={() => void run(subscriptionApi.resume)}
      />
      <Plan summary={summary} />
      <Subscribe
        summary={summary}
        pricing={pricing}
        busy={busy}
        onStart={(interval) => void run(() => subscriptionApi.checkout(interval))}
      />
      {active && (
        <div style={{ ...card, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button style={quietButton} disabled={busy} onClick={() => void run(subscriptionApi.paymentMethod)}>
            Change card
          </button>
          {!summary.subscription?.cancelAtPeriodEnd && !confirmCancel && (
            <button style={quietButton} disabled={busy} onClick={() => setConfirmCancel(true)}>
              Cancel subscription
            </button>
          )}
          {confirmCancel && (
            <>
              <span style={{ alignSelf: 'center', fontSize: 14 }}>
                You keep what you paid for until {fmtDate(summary.subscription?.periodEnd ?? new Date().toISOString())}.
              </span>
              <button
                style={button}
                disabled={busy}
                onClick={() => {
                  setConfirmCancel(false);
                  void run(subscriptionApi.cancel);
                }}
              >
                Yes, cancel
              </button>
              <button style={quietButton} onClick={() => setConfirmCancel(false)}>
                Keep it
              </button>
            </>
          )}
        </div>
      )}
      <Invoices invoices={invoices} />
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={<p style={{ padding: 24 }}>Loading…</p>}>
      <BillingPageInner />
    </Suspense>
  );
}
