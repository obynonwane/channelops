'use client';

import { useState, useEffect } from 'react';

const CARD: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--surface-border)',
  borderRadius: 12,
  padding: 20,
  marginBottom: 16,
};

type CrmConnection = {
  id: string;
  provider: string;
  status: 'pending' | 'connected' | 'error';
  lastSyncedAt: string | null;
};

type CrmPlatformDef = {
  id: string;
  name: string;
  logo: string;
  description: string;
};

const CRM_DEFS: CrmPlatformDef[] = [
  { id: 'hubspot',     name: 'HubSpot',    logo: '🟠', description: 'Sync contacts and companies. Auto-tag partners from HubSpot deals.' },
  { id: 'salesforce',  name: 'Salesforce', logo: '☁️', description: 'Pull partner accounts from Salesforce. Keep partner lists in sync automatically.' },
  { id: 'pipedrive',   name: 'Pipedrive',  logo: '🎯', description: 'Sync deals and contacts. Map deal stage to partner status.' },
  { id: 'attio',       name: 'Attio',      logo: '🔷', description: 'Pull workspace members from Attio lists as ChannelOps partners.' },
];

export default function CrmPage() {
  const [connections, setConnections] = useState<CrmConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);

  async function loadConnections() {
    try {
      const res = await fetch('/api/crm', { credentials: 'include' });
      const data = await res.json() as { connections: CrmConnection[] };
      setConnections(data.connections ?? []);
    } catch {
      setError('Failed to load CRM connections');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadConnections(); }, []);

  function getConnection(provider: string): CrmConnection | undefined {
    return connections.find(c => c.provider === provider);
  }

  async function handleConnect(provider: string) {
    setActionLoading(provider);
    setError(null);
    try {
      const res = await fetch(`/api/crm/${provider}/connect`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json() as { authUrl?: string; error?: string };
      if (data.authUrl) {
        window.location.href = data.authUrl;
      } else {
        setError(data.error ?? 'Failed to start connection');
        setActionLoading(null);
      }
    } catch {
      setError('Failed to start connection');
      setActionLoading(null);
    }
  }

  async function handleDisconnect(provider: string) {
    setActionLoading(provider);
    setError(null);
    try {
      await fetch(`/api/crm/${provider}/disconnect`, { method: 'POST', credentials: 'include' });
      await loadConnections();
    } catch {
      setError('Failed to disconnect');
    } finally {
      setActionLoading(null);
    }
  }

  async function handleSync() {
    setSyncLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/crm/sync', { method: 'POST', credentials: 'include' });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (data.error) setError(data.error);
      else await loadConnections();
    } catch {
      setError('Sync failed');
    } finally {
      setSyncLoading(false);
    }
  }

  const hasConnected = connections.some(c => c.status === 'connected');

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold mb-2">CRM Integration</h1>
      <p className="text-slate-400 text-sm mb-8">
        Connect your CRM to keep partner lists in sync automatically.
      </p>

      {error && (
        <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#FCA5A5' }}>
          {error}
        </div>
      )}

      {/* How it works */}
      <div style={CARD}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">How it works</p>
        <div className="flex gap-6 flex-wrap">
          {[
            { step: '1', label: 'Connect', desc: 'Authorise your CRM account' },
            { step: '2', label: 'Map fields', desc: 'Match CRM contacts to ChannelOps partners' },
            { step: '3', label: 'Auto-synced', desc: 'Partners stay in sync automatically' },
          ].map(s => (
            <div key={s.step} className="flex items-start gap-3 flex-1 min-w-[140px]">
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold"
                style={{ background: '#C84000', color: '#fff' }}
              >
                {s.step}
              </div>
              <div>
                <p className="text-sm font-medium">{s.label}</p>
                <p className="text-xs text-slate-500">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sync now button */}
      {hasConnected && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button
            onClick={handleSync}
            disabled={syncLoading}
            style={{ fontSize: 13, color: '#60A5FA', background: 'none', border: '1px solid rgba(96,165,250,0.3)', borderRadius: 6, padding: '6px 14px', cursor: 'pointer', opacity: syncLoading ? 0.6 : 1 }}
          >
            {syncLoading ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      )}

      {/* CRM platforms */}
      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>Loading…</p>
      ) : (
        <div className="space-y-3">
          {CRM_DEFS.map(platform => {
            const conn = getConnection(platform.id);
            const isConnected = conn?.status === 'connected';
            const lastSynced = conn?.lastSyncedAt ? new Date(conn.lastSyncedAt).toLocaleString() : null;
            const busy = actionLoading === platform.id;

            return (
              <div
                key={platform.id}
                className="rounded-xl p-4 flex items-center gap-4"
                style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
              >
                <span className="text-2xl shrink-0">{platform.logo}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="text-sm font-semibold">{platform.name}</p>
                    <span
                      className="text-xs px-1.5 py-0.5 rounded-full"
                      style={{
                        background: isConnected ? 'rgba(74,222,128,0.12)' : 'rgba(100,116,139,0.15)',
                        color: isConnected ? '#4ADE80' : '#64748B',
                      }}
                    >
                      {isConnected ? 'Connected' : 'Not connected'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate">{platform.description}</p>
                  {lastSynced && (
                    <p className="text-xs text-slate-600 mt-0.5">Last synced: {lastSynced}</p>
                  )}
                </div>
                {isConnected ? (
                  <button
                    onClick={() => handleDisconnect(platform.id)}
                    disabled={busy}
                    className="text-xs text-red-400 hover:text-red-300 transition-colors shrink-0"
                    style={{ border: '1px solid rgba(248,113,113,0.2)', borderRadius: 6, padding: '5px 10px', background: 'none', cursor: 'pointer', opacity: busy ? 0.6 : 1 }}
                  >
                    {busy ? '…' : 'Disconnect'}
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect(platform.id)}
                    disabled={busy}
                    className="text-xs font-medium transition-colors shrink-0 disabled:opacity-50"
                    style={{ background: '#C84000', color: '#fff', borderRadius: 6, padding: '5px 12px', border: 'none', cursor: 'pointer' }}
                  >
                    {busy ? 'Connecting…' : 'Connect'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-slate-600 mt-6">
        More integrations coming: Notion, Airtable, Google Sheets.{' '}
        <a href="mailto:hello@channelops.io" className="text-blue-400 hover:text-blue-300">Request one →</a>
      </p>
    </div>
  );
}
