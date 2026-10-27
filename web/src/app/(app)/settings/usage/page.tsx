'use client';

import Link from 'next/link';

type Quota = {
  label: string;
  used: number;
  limit: number;
  unit?: string;
  suffix?: string;
};

type AiCategory = { label: string; used: number; pct: number };

const PERIOD = '1 Nov – 30 Nov 2024';
const DAYS_ELAPSED = 22;
const DAYS_TOTAL = 30;

const QUOTAS: Quota[] = [
  { label: 'Channels', used: 38, limit: 40, unit: 'channels' },
  { label: 'Broadcasts', used: 187, limit: 250, unit: 'broadcasts' },
  { label: 'Email sends', used: 4200, limit: 10000, unit: 'emails' },
];

const AI_USED = 21400;
const AI_LIMIT = 30000;
const AI_CATEGORIES: AiCategory[] = [
  { label: 'Announcement formatting', used: 4200, pct: 23 },
  { label: 'Composition checks', used: 1100, pct: 6 },
  { label: 'Monitoring classification', used: 9800, pct: 53 },
  { label: 'Conversational queries', used: 2100, pct: 11 },
  { label: 'Agent drafts', used: 1200, pct: 7 },
];

const SMS_COUNT = 312;
const WA_USED = 148;
const WA_LIMIT = 1250;

function pct(used: number, limit: number) {
  return Math.round((used / limit) * 100);
}

function barColor(p: number) {
  if (p >= 80) return '#F59E0B';
  if (p < 60) return '#22C55E';
  return '#3B82F6';
}

function fmt(n: number) {
  return n.toLocaleString();
}

function ProgressBar({ used, limit }: { used: number; limit: number }) {
  const p = pct(used, limit);
  return (
    <div style={{ height: 6, background: 'rgba(255,255,255,0.08)', borderRadius: 3, overflow: 'hidden', flex: 1 }}>
      <div style={{ width: `${Math.min(p, 100)}%`, height: '100%', background: barColor(p), borderRadius: 3, transition: 'width 0.3s' }} />
    </div>
  );
}

function QuotaRow({ q }: { q: Quota }) {
  const p = pct(q.used, q.limit);
  const projectedEOM = Math.round((q.used / DAYS_ELAPSED) * DAYS_TOTAL);
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.85)' }}>
          {q.label} {p >= 80 && <span style={{ color: '#F59E0B' }}>⚠</span>}
        </span>
        <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>
          {fmt(q.used)} / {fmt(q.limit)}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <ProgressBar used={q.used} limit={q.limit} />
        <span style={{ fontSize: 12, color: barColor(p), fontWeight: 600, minWidth: 36, textAlign: 'right' }}>{p}%</span>
      </div>
      {projectedEOM > q.limit && (
        <p style={{ fontSize: 11, color: '#F59E0B', marginTop: 4 }}>
          Projected month-end: {fmt(projectedEOM)} — overage at $4/channel above limit
        </p>
      )}
      {p < 100 && projectedEOM <= q.limit && (
        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
          At this rate you'll use {fmt(projectedEOM)} of {fmt(q.limit)} by month end.
        </p>
      )}
    </div>
  );
}

export default function UsagePage() {
  const aiPct = pct(AI_USED, AI_LIMIT);
  const waPct = pct(WA_USED, WA_LIMIT);
  const anyOver80 = pct(38, 40) >= 80 || aiPct >= 80;

  return (
    <div className="p-8 max-w-2xl">
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 className="text-2xl font-bold mb-1">Usage</h1>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)' }}>Current billing period: {PERIOD}</p>
        </div>
        <Link href="/settings/billing" style={{ fontSize: 13, color: '#60A5FA', textDecoration: 'none' }}>
          ← Billing settings
        </Link>
      </div>

      {anyOver80 && (
        <div style={{
          background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)',
          borderRadius: 10, padding: '12px 16px', marginBottom: 20,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <p style={{ fontSize: 13, color: '#FCD34D', margin: 0 }}>
            You're approaching your plan limits. Upgrade to avoid overages.
          </p>
          <Link href="/pricing" style={{
            fontSize: 12, fontWeight: 600, color: '#fff',
            background: '#C84000', borderRadius: 6, padding: '6px 14px',
            textDecoration: 'none', whiteSpace: 'nowrap',
          }}>
            Upgrade plan →
          </Link>
        </div>
      )}

      <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Plan limits</p>
        {QUOTAS.map(q => <QuotaRow key={q.label} q={q} />)}
      </div>

      <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">AI Classifications</p>
          <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>{fmt(AI_USED)} / {fmt(AI_LIMIT)}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <ProgressBar used={AI_USED} limit={AI_LIMIT} />
          <span style={{ fontSize: 12, color: barColor(aiPct), fontWeight: 600, minWidth: 36, textAlign: 'right' }}>{aiPct}%</span>
        </div>
        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 16 }}>
          At this rate you'll use {fmt(Math.round((AI_USED / DAYS_ELAPSED) * DAYS_TOTAL))} of {fmt(AI_LIMIT)} by month end.
          Overage rate: $0.02 per unit above {fmt(AI_LIMIT)}.
        </p>
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {AI_CATEGORIES.map(c => (
            <div key={c.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)', flex: 1 }}>{c.label}</span>
              <div style={{ width: 80, height: 4, background: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' }}>
                <div style={{ width: `${c.pct}%`, height: '100%', background: '#3B82F6', borderRadius: 2 }} />
              </div>
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', minWidth: 60, textAlign: 'right' }}>
                {fmt(c.used)} ({c.pct}%)
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl p-5 mb-4" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Usage-based charges</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.85)', marginBottom: 2 }}>SMS messages</p>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{fmt(SMS_COUNT)} messages · $0.01/msg</p>
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.7)' }}>${(SMS_COUNT * 0.01).toFixed(2)}</span>
          </div>
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.85)', marginBottom: 2 }}>
                WhatsApp conversations {waPct >= 80 && <span style={{ color: '#F59E0B' }}>⚠</span>}
              </p>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{fmt(WA_USED)} of {fmt(WA_LIMIT)} included · $0.20/conversation over limit</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ProgressBar used={WA_USED} limit={WA_LIMIT} />
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', minWidth: 36 }}>{waPct}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <p style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.85)', marginBottom: 2 }}>Overage charges this period</p>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>Appears as a line item on your next invoice</p>
          </div>
          <span style={{ fontSize: 16, fontWeight: 700, color: '#22C55E' }}>$0.00</span>
        </div>
      </div>
    </div>
  );
}
