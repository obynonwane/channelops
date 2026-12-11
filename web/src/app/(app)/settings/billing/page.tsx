'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { money, type PublicPricing } from '../../../../lib/billing-format';
import { fetchPricing, subscriptionApi, type BillingSummary, type CustomerInvoice } from '../../../../lib/billing-api';
import { fmtDate } from '../../../../lib/fmt';

const card: React.CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 12,
  padding: '20px 24px',
  marginBottom: 16,
};

const button: React.CSSProperties = {
  background: 'var(--color-accent)',
  color: 'var(--color-surface)',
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
  pack: 'Credits',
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

function Paused({ summary, busy, onPay, onResume }: BannerProps) {
  const canPayNow = summary.canPay && summary.subscription?.status === 'active';
  return (
    <Notice tone="warn">
      <p style={{ margin: '0 0 12px' }}>
        Sending is paused. Your team can still sign in, look around and export. Scheduled messages go out within an hour
        after payment.
      </p>
      {canPayNow && (
        <button style={button} disabled={busy} onClick={onPay}>
          Pay now
        </button>
      )}
      <EndingNote summary={summary} busy={busy} onResume={onResume} />
    </Notice>
  );
}

function EndingNote({ summary, busy, onResume }: Pick<BannerProps, 'summary' | 'busy' | 'onResume'>) {
  if (!summary.subscription?.cancelAtPeriodEnd) return null;
  return (
    <p style={{ margin: '12px 0 0', fontSize: 14 }}>
      You asked to cancel, so the subscription ends on {fmtDate(summary.subscription.periodEnd)}.{' '}
      <button style={quietButton} disabled={busy} onClick={onResume}>
        Keep my subscription
      </button>
    </p>
  );
}

function Failed({ summary, busy, onPay, onResume }: BannerProps) {
  return (
    <Notice tone="warn">
      <p style={{ margin: '0 0 12px' }}>
        Your last payment did not go through. We will try again, and you can pay now to keep sending.
      </p>
      <button style={button} disabled={busy} onClick={onPay}>
        Pay now
      </button>
      <EndingNote summary={summary} busy={busy} onResume={onResume} />
    </Notice>
  );
}

function trialLine(trialEndsAt: string): string {
  const when = fmtDate(trialEndsAt);
  return new Date(trialEndsAt) < new Date() ? `Your free trial ended on ${when}.` : `Your free trial ends on ${when}.`;
}

function Banner(props: BannerProps) {
  const { summary, busy, onResume } = props;
  const end = summary.subscription ? fmtDate(summary.subscription.periodEnd) : '';
  switch (summary.state) {
    case 'read_only':
      return <Paused {...props} />;
    case 'payment_failed':
      return <Failed {...props} />;
    case 'cancelling':
      return (
        <Notice tone="info">
          <p style={{ margin: '0 0 12px' }}>Your subscription ends on {end}. After that, sending stops.</p>
          <button style={quietButton} disabled={busy} onClick={onResume}>
            Keep my subscription
          </button>
        </Notice>
      );
    case 'canceled':
      return <Notice tone="warn">Your subscription has ended, so sending is paused. Start a new one below.</Notice>;
    case 'trial':
      return summary.trialEndsAt ? <Notice tone="info">{trialLine(summary.trialEndsAt)}</Notice> : null;
    default:
      return null;
  }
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

function canStartSubscription(summary: BillingSummary): boolean {
  if (summary.plan === 'enterprise' && !summary.subscription) return false;
  if (summary.state === 'trial' || summary.state === 'canceled') return true;
  return summary.state === 'read_only' && summary.subscription?.status !== 'active';
}

function Choices({
  pricing,
  seats,
  busy,
  onStart,
}: Pick<SubscribeProps, 'pricing' | 'busy' | 'onStart'> & { seats: number }) {
  if (pricing === null) return <p style={{ margin: 0 }}>Loading prices…</p>;
  if (pricing.seatPriceCents <= 0)
    return <p style={{ margin: 0 }}>Prices have not been set yet. Please ask ChannelOps support.</p>;
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <button style={button} disabled={busy} onClick={() => onStart('month')}>
        Monthly: {money(pricing.monthlyCents * seats)}
      </button>
      <button style={button} disabled={busy} onClick={() => onStart('year')}>
        Yearly: {money(pricing.annualCents * seats)}
      </button>
    </div>
  );
}

function Subscribe({ summary, pricing, busy, onStart }: SubscribeProps) {
  if (summary.plan === 'enterprise' && !summary.subscription) {
    return <div style={card}>Your plan is managed by ChannelOps. Contact us for anything about billing.</div>;
  }
  if (!canStartSubscription(summary)) return null;
  if (!summary.canPay) return <div style={card}>Payments are not open yet. Please ask ChannelOps support.</div>;
  const seats = Math.max(1, summary.seats);
  return (
    <div style={card}>
      <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Choose how to pay</h2>
      <p style={{ margin: '0 0 16px', color: 'var(--color-text-secondary)', fontSize: 14 }}>
        {seats} {seats === 1 ? 'seat' : 'seats'}. You pay for the people who can sign in.
      </p>
      <Choices pricing={pricing} seats={seats} busy={busy} onStart={onStart} />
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
  const notCompleted = ['cancelled', 'canceled', 'failed'].includes(searchParams.get('status') ?? '');
  const confirming = returned && !notCompleted;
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
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Billing could not be loaded.');
    }
  }, []);

  useEffect(() => {
    void load();
    fetchPricing()
      .then(setPricing)
      .catch(() => null);
  }, [load]);

  useEffect(() => {
    if (!confirming) return;
    const timer = setInterval(() => void load(), 4000);
    const stop = setTimeout(() => clearInterval(timer), 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [confirming, load]);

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

  async function changeCard() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await subscriptionApi.paymentMethod().catch(() => subscriptionApi.pay());
      window.location.href = url;
    } catch {
      setError('A new card can be added when your next payment is due, or after a payment fails.');
      setBusy(false);
    }
  }

  if (error && !summary) return <p style={{ padding: 24 }}>{error}</p>;
  if (!summary) return <p style={{ padding: 24 }}>Loading…</p>;

  const active = summary.subscription?.status === 'active';
  return (
    <div style={{ maxWidth: 720, padding: 24 }}>
      <h1 style={{ fontSize: 24, margin: '0 0 20px' }}>Billing</h1>
      {notCompleted && <Notice tone="warn">The payment was not completed, and you have not been charged.</Notice>}
      {confirming && summary.state === 'trial' && (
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
          <button style={quietButton} disabled={busy} onClick={() => void changeCard()}>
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
