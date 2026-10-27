'use client';

import { useState } from 'react';
import Link from 'next/link';

const PLAN = {
  name: 'Pro',
  price: 169,
  channels: 40,
  seats: 8,
  broadcasts: 250,
  nextBillingDate: 'December 1, 2024',
};

const INVOICES = [
  { month: 'November 2024', amount: 169, status: 'Paid' },
  { month: 'October 2024', amount: 169, status: 'Paid' },
  { month: 'September 2024', amount: 169, status: 'Paid' },
];

export default function BillingPage() {
  const [showCancel, setShowCancel] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  return (
    <div className="p-8 max-w-xl">
      <h1 className="text-2xl font-bold mb-2">Billing</h1>
      <p className="text-slate-400 text-sm mb-8">Manage your plan, payment method, and invoices.</p>

      <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Current plan</p>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}>{PLAN.name}</span>
              <span style={{
                fontSize: 11, fontWeight: 600, background: 'rgba(200,64,0,0.15)',
                color: '#F97316', padding: '2px 8px', borderRadius: 4,
              }}>Active</span>
            </div>
            <p style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
              ${PLAN.price}<span style={{ fontSize: 14, fontWeight: 400, color: 'rgba(255,255,255,0.5)' }}>/month</span>
            </p>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              {[
                `${PLAN.channels} channels`,
                `${PLAN.seats} seats`,
                `${PLAN.broadcasts} broadcasts/mo`,
              ].map(feat => (
                <span key={feat} style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ color: '#22C55E', fontSize: 10 }}>✓</span> {feat}
                </span>
              ))}
            </div>
          </div>
          <Link href="/pricing" style={{
            fontSize: 12, fontWeight: 600, color: '#fff',
            background: '#C84000', borderRadius: 6, padding: '8px 16px',
            textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
          }}>
            Upgrade plan
          </Link>
        </div>
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', marginTop: 16, paddingTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.7)', marginBottom: 2 }}>
                Switch to annual billing — save 2 months
              </p>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>$1,690/year instead of $2,028</p>
            </div>
            <Link href="/pricing" style={{ fontSize: 13, color: '#60A5FA', textDecoration: 'none' }}>Switch →</Link>
          </div>
        </div>
      </div>

      <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Payment</p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36, height: 24, background: '#1A56DB', borderRadius: 4,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 8, fontWeight: 700, color: '#fff', letterSpacing: 0.5,
            }}>VISA</div>
            <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>Visa ending 4242</span>
          </div>
          <button style={{ fontSize: 12, color: '#60A5FA', background: 'none', border: 'none', cursor: 'pointer' }}>
            Update →
          </button>
        </div>
        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
          Next billing date: <span style={{ color: 'rgba(255,255,255,0.65)' }}>{PLAN.nextBillingDate}</span>
        </p>
      </div>

      <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">Billing history</p>
          <Link href="/settings/usage" style={{ fontSize: 12, color: '#60A5FA', textDecoration: 'none' }}>
            View usage details →
          </Link>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {INVOICES.map((inv, i) => (
            <div key={inv.month} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 0',
              borderTop: i > 0 ? '1px solid rgba(255,255,255,0.06)' : 'none',
            }}>
              <div>
                <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', marginBottom: 2 }}>{inv.month}</p>
                <span style={{
                  fontSize: 11, fontWeight: 600, background: 'rgba(34,197,94,0.12)',
                  color: '#22C55E', padding: '1px 6px', borderRadius: 4,
                }}>{inv.status}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.8)' }}>${inv.amount}.00</span>
                <button style={{ fontSize: 12, color: '#60A5FA', background: 'none', border: 'none', cursor: 'pointer' }}>
                  Download
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid rgba(239,68,68,0.2)' }}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Danger zone</p>
        {cancelled ? (
          <div style={{ padding: '12px 0' }}>
            <p style={{ fontSize: 13, color: '#22C55E', fontWeight: 500 }}>
              Your cancellation has been recorded. Access continues until December 1, 2024.
            </p>
          </div>
        ) : !showCancel ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.8)', marginBottom: 2 }}>Cancel plan</p>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                Access continues to the end of your billing period.
              </p>
            </div>
            <button
              onClick={() => setShowCancel(true)}
              style={{
                fontSize: 13, fontWeight: 500, color: '#EF4444', background: 'none',
                border: '1px solid rgba(239,68,68,0.35)', borderRadius: 6,
                padding: '7px 14px', cursor: 'pointer',
              }}
            >
              Cancel plan
            </button>
          </div>
        ) : (
          <div style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, padding: 16 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: '#FCA5A5', marginBottom: 8 }}>
              Before you cancel:
            </p>
            <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)', marginBottom: 12, lineHeight: 1.5 }}>
              You have <strong style={{ color: '#fff' }}>2 scheduled announcements</strong> after your plan end date (December 1).
              These will <strong style={{ color: '#FCA5A5' }}>NOT be sent</strong> after your plan ends.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link href="/announcements" style={{
                fontSize: 13, fontWeight: 500, color: '#60A5FA',
                border: '1px solid rgba(96,165,250,0.35)', borderRadius: 6,
                padding: '7px 14px', textDecoration: 'none',
              }}>
                View announcements →
              </Link>
              <button
                onClick={() => setCancelled(true)}
                style={{
                  fontSize: 13, fontWeight: 500, color: '#EF4444', background: 'none',
                  border: '1px solid rgba(239,68,68,0.35)', borderRadius: 6,
                  padding: '7px 14px', cursor: 'pointer',
                }}
              >
                Cancel plan anyway
              </button>
              <button
                onClick={() => setShowCancel(false)}
                style={{
                  fontSize: 13, color: 'rgba(255,255,255,0.5)', background: 'none',
                  border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6,
                  padding: '7px 14px', cursor: 'pointer',
                }}
              >
                Keep plan
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
