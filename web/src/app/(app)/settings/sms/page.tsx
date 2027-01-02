'use client';

import { useEffect, useState, useCallback } from 'react';
import { smsNumber, type SmsNumber } from '../../../../lib/api';

// ─── Constants ────────────────────────────────────────────────────────────────

type Months = 3 | 6 | 12;
const DURATION_OPTIONS: { months: Months; label: string; badge?: string }[] = [
  { months: 3, label: '3 months' },
  { months: 6, label: '6 months' },
  { months: 12, label: '12 months', badge: 'Best value' },
];
type Prices = Record<string, number | null>;

// ─── Styles ──────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720 },
  heading: { fontSize: 22, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 },
  sub: { fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 32 },
  card: {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 12,
    padding: 28,
    marginBottom: 24,
  },
  sectionTitle: { fontSize: 15, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 },
  sectionSub: { fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 20 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 8, display: 'block' },
  btn: {
    padding: '9px 18px',
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    border: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
  },
  btnPrimary: {
    background: 'var(--color-brand-ink)',
    color: '#fff',
  },
  btnSecondary: {
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    border: '1px solid var(--color-border)',
  },
  btnDanger: {
    background: 'transparent',
    color: '#dc2626',
    border: '1px solid #fca5a5',
  },
  divider: { borderTop: '1px solid var(--color-border)', margin: '20px 0' },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function addMonths(isoDate: string, months: number): string {
  const d = new Date(isoDate);
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function Spinner() {
  return (
    <span
      style={{
        display: 'inline-block',
        width: 14,
        height: 14,
        border: '2px solid rgba(255,255,255,0.4)',
        borderTopColor: '#fff',
        borderRadius: '50%',
        animation: 'spin 0.6s linear infinite',
      }}
    />
  );
}

// ─── Duration Picker ─────────────────────────────────────────────────────────

function DurationPicker({
  selected,
  onChange,
  prices,
}: {
  selected: Months;
  onChange: (m: Months) => void;
  prices: Prices;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {DURATION_OPTIONS.map((opt) => {
        const active = selected === opt.months;
        return (
          <button
            key={opt.months}
            onClick={() => onChange(opt.months)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '10px 14px',
              borderRadius: 8,
              cursor: 'pointer',
              textAlign: 'left',
              background: active ? '#fff7f4' : 'var(--color-surface)',
              border: `1.5px solid ${active ? 'var(--color-brand)' : 'var(--color-border)'}`,
              transition: 'border-color 120ms, background 120ms',
            }}
          >
            <span
              style={{
                width: 16,
                height: 16,
                borderRadius: '50%',
                flexShrink: 0,
                border: `2px solid ${active ? 'var(--color-brand)' : 'var(--color-border)'}`,
                background: active ? 'var(--color-brand)' : 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {active && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff' }} />}
            </span>
            <span style={{ flex: 1, fontSize: 13, fontWeight: active ? 600 : 400, color: 'var(--color-text)' }}>
              {opt.label}
            </span>
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {prices[String(opt.months)] === null ? 'Not available yet' : `${prices[String(opt.months)]} credits`}
            </span>
            {opt.badge && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 7px',
                  borderRadius: 20,
                  background: '#dcfce7',
                  color: '#15803d',
                }}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── Number Section ───────────────────────────────────────────────────────────

function NumberSection({
  number,
  balance,
  prices,
  canManage,
  onActivated,
  onRenewed,
  onReleased,
}: {
  number: SmsNumber | null;
  balance: number;
  prices: Prices;
  canManage: boolean;
  onActivated: (phoneNumber: string, expiresAt: string) => void;
  onRenewed: (expiresAt: string) => void;
  onReleased: () => void;
}) {
  const [activateDuration, setActivateDuration] = useState<Months>(12);
  const [renewDuration, setRenewDuration] = useState<Months>(12);
  const [showRenew, setShowRenew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const activateCost = prices[String(activateDuration)] ?? null;
  const renewCost = prices[String(renewDuration)] ?? null;
  const canActivate = canManage && activateCost !== null && balance >= activateCost;
  const canRenew = canManage && renewCost !== null && balance >= renewCost;

  async function handleActivate() {
    setBusy(true);
    setErr('');
    try {
      const res = await smsNumber.activate(activateDuration);
      onActivated(res.phoneNumber, res.expiresAt);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Activation failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRenew() {
    setBusy(true);
    setErr('');
    try {
      const res = await smsNumber.renew(renewDuration);
      onRenewed(res.expiresAt);
      setShowRenew(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Renewal failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRelease() {
    if (
      !window.confirm(
        'Release this number? It will be permanently removed and you will receive a different number on reactivation.',
      )
    )
      return;
    setBusy(true);
    setErr('');
    try {
      await smsNumber.release();
      onReleased();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Release failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!number) {
    return (
      <div style={S.card}>
        <div style={S.sectionTitle}>Your SMS number</div>
        <div style={S.sectionSub}>
          Get a dedicated phone number for your org. Partners see: [Your Org] message text.
        </div>

        <div style={{ marginBottom: 16 }}>
          <span style={S.label}>Reserve your number for</span>
          <DurationPicker selected={activateDuration} onChange={setActivateDuration} prices={prices} />
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            marginBottom: 16,
            fontSize: 13,
            color: 'var(--color-text-secondary)',
          }}
        >
          <span>
            Cost:{' '}
            <strong style={{ color: 'var(--color-text)' }}>
              {activateCost === null ? 'not set yet' : `${activateCost} credits`}
            </strong>
          </span>
          <span>·</span>
          <span>
            Shared SMS credits:{' '}
            <strong style={{ color: canActivate ? 'var(--color-text)' : '#dc2626' }}>
              {balance.toLocaleString()} credits
            </strong>
          </span>
        </div>

        {!canActivate && (
          <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>
            {!canManage
              ? 'Only an Org Owner or Org Admin can rent a number.'
              : activateCost === null
                ? 'No price is set for this length yet. Ask Sako support.'
                : 'Not enough shared SMS credits. An Org Owner or Org Admin can add credits on the Credits page.'}
          </div>
        )}
        {err && <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>{err}</div>}

        <button
          onClick={handleActivate}
          disabled={busy || !canActivate}
          style={{
            ...S.btn,
            ...S.btnPrimary,
            opacity: busy || !canActivate ? 0.5 : 1,
            cursor: busy || !canActivate ? 'not-allowed' : 'pointer',
          }}
        >
          {busy ? <Spinner /> : null}
          Activate SMS →
        </button>
      </div>
    );
  }

  const expiresDate = fmtDate(number.expiresAt);
  const days = number.daysRemaining;
  const expiringSoon = days <= 30;
  const renewedExpiry = showRenew ? fmtDate(addMonths(number.expiresAt, renewDuration)) : '';

  return (
    <div>
      {expiringSoon && (
        <div
          style={{
            background: '#fef3c7',
            border: '1px solid #fde68a',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            fontSize: 13,
            color: '#92400e',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          ⚠ Your number expires in {days} day{days !== 1 ? 's' : ''}. Renew to keep {number.phoneNumber}.
        </div>
      )}

      <div style={S.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '3px 9px',
              borderRadius: 20,
              background: '#dcfce7',
              color: '#15803d',
            }}
          >
            Active
          </span>
          <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', fontFamily: 'monospace' }}>
            {number.phoneNumber}
          </span>
        </div>

        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 4 }}>
          Expires: <strong style={{ color: 'var(--color-text)' }}>{expiresDate}</strong> ({days} day
          {days !== 1 ? 's' : ''} remaining)
        </div>
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 20 }}>
          Partners see:{' '}
          <code style={{ background: 'var(--color-bg)', padding: '1px 6px', borderRadius: 4 }}>
            [Your Org] message text
          </code>
        </div>

        {!showRenew ? (
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => setShowRenew(true)} style={{ ...S.btn, ...S.btnPrimary }}>
              Renew →
            </button>
            <button
              onClick={handleRelease}
              disabled={busy || !canManage}
              style={{ ...S.btn, ...S.btnDanger, opacity: busy || !canManage ? 0.5 : 1 }}
            >
              {busy ? <Spinner /> : null}
              Release number
            </button>
          </div>
        ) : (
          <div>
            <div style={S.divider} />
            <div style={{ ...S.sectionTitle, marginBottom: 4 }}>Extend your number</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
              Current expiry: {expiresDate} → New expiry: <strong>{renewedExpiry}</strong>
            </div>
            <div style={{ marginBottom: 16 }}>
              <DurationPicker selected={renewDuration} onChange={setRenewDuration} prices={prices} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
              Cost:{' '}
              <strong style={{ color: 'var(--color-text)' }}>
                {renewCost === null ? 'not set yet' : `${renewCost} credits`}
              </strong>{' '}
              · Shared SMS credits:{' '}
              <strong style={{ color: canRenew ? 'var(--color-text)' : '#dc2626' }}>{balance.toLocaleString()}</strong>
            </div>
            {!canRenew && (
              <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>
                {!canManage
                  ? 'Only an Org Owner or Org Admin can renew a number.'
                  : renewCost === null
                    ? 'No price is set for this length yet. Ask Sako support.'
                    : 'Not enough shared SMS credits. An Org Owner or Org Admin can add credits on the Credits page.'}
              </div>
            )}
            {err && <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>{err}</div>}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={handleRenew}
                disabled={busy || !canRenew}
                style={{
                  ...S.btn,
                  ...S.btnPrimary,
                  opacity: busy || !canRenew ? 0.5 : 1,
                  cursor: busy || !canRenew ? 'not-allowed' : 'pointer',
                }}
              >
                {busy ? <Spinner /> : null}
                Confirm renewal
              </button>
              <button
                onClick={() => {
                  setShowRenew(false);
                  setErr('');
                }}
                style={{ ...S.btn, ...S.btnSecondary }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SmsNumbersPage() {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [balance, setBalance] = useState(0);
  const [canManage, setCanManage] = useState(false);
  const [prices, setPrices] = useState<Prices>({});
  const [number, setNumber] = useState<SmsNumber | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const numRes = await smsNumber.get();
      setBalance(numRes.credits);
      setCanManage(numRes.canManage);
      setPrices(numRes.prices);
      setNumber('status' in numRes && numRes.status === 'none' ? null : (numRes as SmsNumber));
    } catch {
      setLoadErr('Could not load SMS settings. Refresh to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function handleActivated(phoneNumber: string, expiresAt: string) {
    const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    setNumber({ id: '', phoneNumber, status: 'active', expiresAt, daysRemaining: days });
    void load();
  }

  function handleRenewed(expiresAt: string) {
    setNumber((prev) =>
      prev
        ? {
            ...prev,
            expiresAt,
            daysRemaining: Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
          }
        : null,
    );
    void load();
  }

  function handleReleased() {
    setNumber(null);
    void load();
  }

  return (
    <div style={S.page}>
      <h1 style={S.heading}>SMS numbers</h1>
      <p style={S.sub}>Rent a dedicated SMS number for your team. It is paid for from your shared SMS credits.</p>

      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160 }}>
          <div
            style={{
              width: 24,
              height: 24,
              border: '2px solid var(--color-border)',
              borderTopColor: 'var(--color-brand)',
              borderRadius: '50%',
              animation: 'spin 0.7s linear infinite',
            }}
          />
        </div>
      )}

      {!loading && loadErr && (
        <div
          style={{
            background: '#fee2e2',
            border: '1px solid #fca5a5',
            borderRadius: 8,
            padding: '12px 16px',
            fontSize: 13,
            color: '#991b1b',
          }}
        >
          {loadErr}
        </div>
      )}

      {!loading && !loadErr && (
        <>
          <NumberSection
            number={number}
            balance={balance}
            prices={prices}
            canManage={canManage}
            onActivated={handleActivated}
            onRenewed={handleRenewed}
            onReleased={handleReleased}
          />
        </>
      )}
    </div>
  );
}
