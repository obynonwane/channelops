'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { channels as api, type Channel } from '../../../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../lib/platform';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Kit = { platform: string; channelName: string; subject: string; body: string; deeplink?: string };

function KitModal({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`${BASE}/api/channels/${channelId}/onboarding-kit`, { credentials: 'include' })
      .then(r => r.json() as Promise<Kit>)
      .then(setKit)
      .catch(() => {});
  }, [channelId]);

  function copy() {
    if (!kit) return;
    navigator.clipboard.writeText(`Subject: ${kit.subject}\n\n${kit.body}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div style={{ background: 'var(--color-surface)', borderRadius: 12, padding: 28, maxWidth: 520, width: '100%', maxHeight: '80vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>Partner onboarding kit</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', fontSize: 18 }}>✕</button>
        </div>
        {!kit ? <p style={{ color: 'var(--color-text-secondary)' }}>Loading…</p> : (
          <>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Subject</p>
            <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)', marginBottom: 16 }}>{kit.subject}</p>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Message</p>
            <pre style={{ fontSize: 13, color: 'var(--color-text)', background: 'var(--color-surface-subtle)', borderRadius: 8, padding: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginBottom: 16 }}>{kit.body}</pre>
            {kit.deeplink && (
              <p style={{ fontSize: 13, marginBottom: 16 }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Deeplink: </span>
                <a href={kit.deeplink} target="_blank" rel="noreferrer" style={{ color: 'var(--color-brand)' }}>{kit.deeplink}</a>
              </p>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={copy} className="btn btn-secondary" style={{ flex: 1 }}>
                {copied ? '✓ Copied' : 'Copy to clipboard'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const TH: React.CSSProperties = {
  padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 500,
  color: 'var(--color-text-secondary)', textTransform: 'uppercase',
  letterSpacing: '0.05em', background: 'var(--color-surface-subtle)',
};

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <tr key={i} className="table-row">
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: '50%', height: 13 }} /></td>
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: 60, height: 13 }} /></td>
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: 44, height: 20, borderRadius: 4 }} /></td>
        </tr>
      ))}
    </>
  );
}

export default function ChannelsPage() {
  const [rows, setRows] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [kitChannelId, setKitChannelId] = useState<string | null>(null);

  useEffect(() => {
    api.list()
      .then(r => setRows(r.channels))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ padding: 32, maxWidth: 960 }}>
      {kitChannelId && <KitModal channelId={kitChannelId} onClose={() => setKitChannelId(null)} />}
      <PageHeader
        title="Channels"
        description="All connected channels across your workspace."
        action={<Link href="/settings/integrations" className="btn btn-secondary">Add channel</Link>}
      />

      <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && rows.length === 0 ? (
          <EmptyState
            icon={
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="var(--color-text-disabled)" strokeWidth="1.5">
                <circle cx="6" cy="16" r="3" />
                <circle cx="26" cy="8" r="3" />
                <circle cx="26" cy="24" r="3" />
                <path d="M9 16L23 9M9 16L23 23" strokeLinecap="round" />
              </svg>
            }
            message="No channels connected yet."
            action={<Link href="/settings/integrations" className="btn btn-primary">Add your first channel</Link>}
          />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                {['Channel', 'Platform', 'Type', ''].map(h => <th key={h} style={TH}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {loading ? <SkeletonRows /> : rows.map(ch => (
                <tr key={ch.id} className="table-row">
                  <td style={{ padding: '0 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: PLATFORM_COLORS[ch.platform] ?? '#94A3B8', flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{ch.name}</span>
                    </div>
                  </td>
                  <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    {PLATFORM_LABELS[ch.platform] ?? ch.platform}
                  </td>
                  <td style={{ padding: '0 16px' }}>
                    <span className={`badge ${ch.env === 'test' ? 'badge-test' : 'badge-live'}`}>
                      <span className="badge-dot" />
                      {ch.env === 'test' ? 'Test' : 'Live'}
                    </span>
                  </td>
                  <td style={{ padding: '0 16px', textAlign: 'right' }}>
                    <button
                      onClick={() => setKitChannelId(ch.id)}
                      className="btn btn-ghost"
                      style={{ fontSize: 12, padding: '4px 10px' }}
                    >
                      Partner kit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
