'use client';

import { useEffect, useState, useCallback } from 'react';
import { waCredits, type WaCreditTransaction } from '../../../../lib/api';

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
  debit: 'WhatsApp send',
  refund: 'Refund',
};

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
  btnPrimary: { background: '#C84000', color: '#fff' },
  divider: { borderTop: '1px solid var(--color-border)', margin: '20px 0' },
};

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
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

export default function WhatsAppCreditsPage() {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<WaCreditTransaction[]>([]);
  const [selectedBlock, setSelectedBlock] = useState<'starter' | 'standard' | 'pro' | 'volume'>('standard');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const res = await waCredits.get();
      setBalance(res.balance);
      setTransactions(res.transactions);
    } catch {
      setLoadErr('Could not load WhatsApp Credits. Refresh to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handlePurchase() {
    setBusy(true);
    setErr('');
    setToast('');
    try {
      const res = await waCredits.purchase(selectedBlock);
      setBalance(res.balance);
      setTransactions((prev) => [
        {
          id: Math.random().toString(36).slice(2),
          type: 'purchase',
          amount: res.added,
          balanceAfter: res.balance,
          description: `Purchased ${res.added.toLocaleString()} WhatsApp credits (${selectedBlock} package)`,
          referenceId: null,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setToast(`${res.added.toLocaleString()} credits added`);
      setTimeout(() => setToast(''), 4000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Purchase failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const chosenBlock = CREDIT_BLOCKS.find((b) => b.key === selectedBlock)!;

  return (
    <div style={S.page}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      <h1 style={S.heading}>WhatsApp Credits</h1>
      <p style={S.sub}>
        WhatsApp charges per conversation window by country and message category. Credits cover those costs — 1 credit =
        $0.01. Unused credits never expire.
      </p>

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
          {/* How it works */}
          <div style={{ ...S.card, background: '#fff7f4', border: '1px solid #fed7aa' }}>
            <div style={{ ...S.sectionTitle, marginBottom: 8 }}>How WhatsApp pricing works</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
              When you send a WhatsApp announcement, we classify your message as <strong>marketing</strong>,{' '}
              <strong>utility</strong>, or <strong>authentication</strong>. The cost per contact varies by their country
              — credits are deducted from your balance before delivery begins. If your balance is too low, the send is
              blocked so you can top up first.
            </div>
          </div>

          {/* Balance + purchase */}
          <div style={S.card}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={S.sectionTitle}>Balance</span>
              <span
                style={{
                  fontSize: 28,
                  fontWeight: 700,
                  color: 'var(--color-text)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {balance.toLocaleString()}
                <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--color-text-secondary)', marginLeft: 6 }}>
                  credits
                </span>
              </span>
            </div>
            <div style={{ ...S.sectionSub, marginBottom: 24 }}>1 credit = $0.01 · Credits never expire</div>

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
                    <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
                      {block.label}
                    </div>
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
                          {txn.description && txn.description !== (TXN_LABELS[txn.type] ?? '') && (
                            <span style={{ color: 'var(--color-text-secondary)', marginLeft: 6 }}>
                              — {txn.description}
                            </span>
                          )}
                        </span>
                        <span style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }}>
                          {fmtDate(txn.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Category reference */}
          <div style={S.card}>
            <div style={{ ...S.sectionTitle, marginBottom: 4 }}>Message categories</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
              We auto-classify your announcement using AI. You can override the category before sending.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { name: 'Marketing', desc: 'Promotions, offers, newsletters, product launches', color: '#C84000' },
                {
                  name: 'Utility',
                  desc: 'Order updates, delivery notifications, account alerts, reminders',
                  color: '#2563eb',
                },
                { name: 'Authentication', desc: 'OTPs, verification codes, login confirmations', color: '#059669' },
              ].map((cat) => (
                <div
                  key={cat.name}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'var(--color-bg)',
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 20,
                      background: cat.color + '18',
                      color: cat.color,
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    {cat.name}
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{cat.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
