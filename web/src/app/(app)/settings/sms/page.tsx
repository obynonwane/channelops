'use client';

import { useEffect, useState, useCallback } from 'react';
import { smsCredits, smsNumber, type SmsNumber, type SmsCreditTransaction } from '../../../../lib/api';

// ─── Constants ────────────────────────────────────────────────────────────────

const DURATION_OPTIONS: { months: 3 | 6 | 12; credits: number; label: string; badge?: string }[] = [
  { months: 3, credits: 45, label: '3 months' },
  { months: 6, credits: 80, label: '6 months' },
  { months: 12, credits: 150, label: '12 months', badge: 'Best value' },
];

const CREDIT_BLOCKS: {
  key: 'starter' | 'standard' | 'pro' | 'volume';
  credits: number;
  price: string;
  label: string;
}[] = [
  { key: 'starter', credits: 500, price: '$5', label: 'Starter' },
  { key: 'standard', credits: 2000, price: '$18', label: 'Standard' },
  { key: 'pro', credits: 5000, price: '$40', label: 'Pro' },
  { key: 'volume', credits: 15000, price: '$100', label: 'Volume' },
];

const TXN_LABELS: Record<string, string> = {
  purchase: 'Credits purchased',
  number_reservation: 'Number reserved',
  number_renewal: 'Number renewed',
  send: 'SMS sent',
  refund: 'Refund',
  expiry_release: 'Number expired',
};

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
    background: '#C84000',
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

function DurationPicker({ selected, onChange }: { selected: 3 | 6 | 12; onChange: (m: 3 | 6 | 12) => void }) {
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
              border: `1.5px solid ${active ? '#C84000' : 'var(--color-border)'}`,
              transition: 'border-color 120ms, background 120ms',
            }}
          >
            <span
              style={{
                width: 16,
                height: 16,
                borderRadius: '50%',
                flexShrink: 0,
                border: `2px solid ${active ? '#C84000' : 'var(--color-border)'}`,
                background: active ? '#C84000' : 'transparent',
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
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{opt.credits} credits</span>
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
  onActivated,
  onRenewed,
  onReleased,
}: {
  number: SmsNumber | null;
  balance: number;
  onActivated: (phoneNumber: string, expiresAt: string, newBalance: number) => void;
  onRenewed: (expiresAt: string, newBalance: number) => void;
  onReleased: () => void;
}) {
  const [activateDuration, setActivateDuration] = useState<3 | 6 | 12>(12);
  const [renewDuration, setRenewDuration] = useState<3 | 6 | 12>(12);
  const [showRenew, setShowRenew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const activateCost = DURATION_OPTIONS.find((o) => o.months === activateDuration)!.credits;
  const renewCost = DURATION_OPTIONS.find((o) => o.months === renewDuration)!.credits;
  const canActivate = balance >= activateCost;
  const canRenew = balance >= renewCost;

  async function handleActivate() {
    setBusy(true);
    setErr('');
    try {
      const res = await smsNumber.activate(activateDuration);
      onActivated(res.phoneNumber, res.expiresAt, res.balance);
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
      onRenewed(res.expiresAt, res.balance);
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
          <DurationPicker selected={activateDuration} onChange={setActivateDuration} />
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
            Cost: <strong style={{ color: 'var(--color-text)' }}>{activateCost} credits</strong>
          </span>
          <span>·</span>
          <span>
            Balance:{' '}
            <strong style={{ color: canActivate ? 'var(--color-text)' : '#dc2626' }}>
              {balance.toLocaleString()} credits
            </strong>
          </span>
        </div>

        {!canActivate && (
          <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>Insufficient credits — buy more below.</div>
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
              disabled={busy}
              style={{ ...S.btn, ...S.btnDanger, opacity: busy ? 0.5 : 1 }}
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
              <DurationPicker selected={renewDuration} onChange={setRenewDuration} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
              Cost: <strong style={{ color: 'var(--color-text)' }}>{renewCost} credits</strong> · Balance:{' '}
              <strong style={{ color: canRenew ? 'var(--color-text)' : '#dc2626' }}>{balance.toLocaleString()}</strong>
            </div>
            {!canRenew && (
              <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>
                Insufficient credits — buy more below.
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

// ─── Credits Section ──────────────────────────────────────────────────────────

function CreditsSection({
  balance,
  transactions,
  onPurchased,
}: {
  balance: number;
  transactions: SmsCreditTransaction[];
  onPurchased: (newBalance: number, added: number) => void;
}) {
  const [selectedBlock, setSelectedBlock] = useState<'starter' | 'standard' | 'pro' | 'volume'>('standard');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const chosenBlock = CREDIT_BLOCKS.find((b) => b.key === selectedBlock)!;

  async function handlePurchase() {
    setBusy(true);
    setErr('');
    setToast('');
    try {
      const res = await smsCredits.purchase(selectedBlock);
      onPurchased(res.balance, res.added);
      setToast(`${res.added.toLocaleString()} credits added`);
      setTimeout(() => setToast(''), 4000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Purchase failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={S.card}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={S.sectionTitle}>SMS Credits</span>
        <span
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--color-text)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {balance.toLocaleString()}
        </span>
      </div>
      <div style={{ ...S.sectionSub, marginBottom: 24 }}>Each SMS you send costs 1 credit. Credits never expire.</div>

      <span style={S.label}>Buy credits</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 16 }}>
        {CREDIT_BLOCKS.map((block) => {
          const active = selectedBlock === block.key;
          return (
            <button
              key={block.key}
              onClick={() => setSelectedBlock(block.key)}
              style={{
                padding: '14px 10px',
                borderRadius: 8,
                cursor: 'pointer',
                textAlign: 'center',
                background: active ? '#fff7f4' : 'var(--color-surface)',
                border: `1.5px solid ${active ? '#C84000' : 'var(--color-border)'}`,
                transition: 'border-color 120ms, background 120ms',
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 2 }}>
                {block.credits.toLocaleString()}
              </div>
              <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{block.label}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: active ? '#C84000' : 'var(--color-text)' }}>
                {block.price}
              </div>
            </button>
          );
        })}
      </div>

      {err && <div style={{ fontSize: 13, color: '#dc2626', marginBottom: 12 }}>{err}</div>}
      {toast && (
        <div
          style={{
            fontSize: 13,
            color: '#15803d',
            background: '#dcfce7',
            borderRadius: 6,
            padding: '8px 12px',
            marginBottom: 12,
            display: 'inline-block',
          }}
        >
          ✓ {toast}
        </div>
      )}

      <button
        onClick={handlePurchase}
        disabled={busy}
        style={{ ...S.btn, ...S.btnPrimary, opacity: busy ? 0.6 : 1, cursor: busy ? 'not-allowed' : 'pointer' }}
      >
        {busy ? <Spinner /> : null}
        Buy {chosenBlock.credits.toLocaleString()} credits
      </button>

      {transactions.length > 0 && (
        <>
          <div style={S.divider} />
          <span style={S.label}>Recent transactions</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {transactions.map((txn) => {
              const positive = txn.amount > 0;
              return (
                <div
                  key={txn.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '8px 0',
                    borderBottom: '1px solid var(--color-border)',
                    fontSize: 13,
                  }}
                >
                  <span
                    style={{
                      minWidth: 52,
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: positive ? '#15803d' : 'var(--color-text-secondary)',
                    }}
                  >
                    {positive ? '+' : ''}
                    {txn.amount.toLocaleString()}
                  </span>
                  <span style={{ flex: 1, color: 'var(--color-text)' }}>
                    {TXN_LABELS[txn.type] ?? txn.type}
                    {txn.description && txn.description !== TXN_LABELS[txn.type] && (
                      <span style={{ color: 'var(--color-text-secondary)', marginLeft: 6 }}>— {txn.description}</span>
                    )}
                  </span>
                  <span style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }}>{fmtDate(txn.createdAt)}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SmsCreditsPage() {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<SmsCreditTransaction[]>([]);
  const [number, setNumber] = useState<SmsNumber | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const [creditRes, numRes] = await Promise.all([smsCredits.getBalance(), smsNumber.get()]);
      setBalance(creditRes.balance);
      setTransactions(creditRes.transactions);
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

  function handleActivated(phoneNumber: string, expiresAt: string, newBalance: number) {
    const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    setNumber({ id: '', phoneNumber, status: 'active', expiresAt, daysRemaining: days });
    setBalance(newBalance);
    void load();
  }

  function handleRenewed(expiresAt: string, newBalance: number) {
    setNumber((prev) =>
      prev
        ? {
            ...prev,
            expiresAt,
            daysRemaining: Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
          }
        : null,
    );
    setBalance(newBalance);
    void load();
  }

  function handleReleased() {
    setNumber(null);
    void load();
  }

  function handlePurchased(newBalance: number, added: number) {
    setBalance(newBalance);
    setTransactions((prev) => [
      {
        id: crypto.randomUUID(),
        type: 'purchase',
        amount: added,
        balanceAfter: newBalance,
        description: `Purchased ${added.toLocaleString()} SMS credits`,
        referenceId: null,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  }

  return (
    <div style={S.page}>
      <h1 style={S.heading}>SMS Credits</h1>
      <p style={S.sub}>Manage your dedicated SMS number and credit balance.</p>

      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 160 }}>
          <div
            style={{
              width: 24,
              height: 24,
              border: '2px solid var(--color-border)',
              borderTopColor: '#C84000',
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
            onActivated={handleActivated}
            onRenewed={handleRenewed}
            onReleased={handleReleased}
          />
          <CreditsSection balance={balance} transactions={transactions} onPurchased={handlePurchased} />
        </>
      )}
    </div>
  );
}
