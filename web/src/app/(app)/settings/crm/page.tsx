'use client';

import { useState, useEffect } from 'react';
import { SUPPORT_EMAIL } from '@/lib/support-email';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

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
  connectType: 'oauth' | 'pat';
};

const CRM_DEFS: CrmPlatformDef[] = [
  {
    id: 'hubspot',
    name: 'HubSpot',
    logo: '🟠',
    description: 'Sync contacts and companies. Auto-tag partners from HubSpot deals.',
    connectType: 'oauth',
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    logo: '☁️',
    description: 'Pull partner accounts from Salesforce. Keep partner lists in sync automatically.',
    connectType: 'oauth',
  },
  {
    id: 'pipedrive',
    name: 'Pipedrive',
    logo: '🎯',
    description: 'Sync deals and contacts. Map deal stage to partner status.',
    connectType: 'oauth',
  },
  {
    id: 'attio',
    name: 'Attio',
    logo: '🔷',
    description: 'Pull workspace members from Attio lists as Sako partners.',
    connectType: 'oauth',
  },
  {
    id: 'notion',
    name: 'Notion',
    logo: '⬜',
    description: 'Sync a Notion database of contacts directly as Sako partners.',
    connectType: 'oauth',
  },
  {
    id: 'airtable',
    name: 'Airtable',
    logo: '🟦',
    description: 'Connect an Airtable base and table. Contacts sync as Sako partners.',
    connectType: 'pat',
  },
];

type AirtableForm = { accessToken: string; baseId: string; tableName: string };

export default function CrmPage() {
  const [connections, setConnections] = useState<CrmConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);

  // Airtable PAT modal
  const [airtableModal, setAirtableModal] = useState(false);
  const [airtableForm, setAirtableForm] = useState<AirtableForm>({ accessToken: '', baseId: '', tableName: '' });
  const [airtableError, setAirtableError] = useState<string | null>(null);
  const [airtableSaving, setAirtableSaving] = useState(false);

  async function loadConnections() {
    try {
      const res = await fetch(`${BASE}/api/crm`, { credentials: 'include' });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Failed to load (${res.status})`);
      }
      const data = (await res.json()) as { connections: CrmConnection[] };
      setConnections(data.connections ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load CRM connections');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConnections();
  }, []);

  // Check URL for post-OAuth success/error
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const err = params.get('error');
    if (connected || err) {
      window.history.replaceState({}, '', window.location.pathname);
      if (err) setError(err === 'oauth_failed' ? 'OAuth connection failed. Please try again.' : 'Connection failed.');
      else void loadConnections();
    }
  }, []);

  function getConnection(provider: string): CrmConnection | undefined {
    return connections.find((c) => c.provider === provider);
  }

  async function handleConnect(platform: CrmPlatformDef) {
    if (platform.connectType === 'pat') {
      setAirtableForm({ accessToken: '', baseId: '', tableName: '' });
      setAirtableError(null);
      setAirtableModal(true);
      return;
    }

    setActionLoading(platform.id);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/crm/${platform.id}/connect`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json()) as { authUrl?: string; error?: string };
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

  async function handleAirtableSave() {
    const { accessToken, baseId, tableName } = airtableForm;
    if (!accessToken.trim() || !baseId.trim() || !tableName.trim()) {
      setAirtableError('All three fields are required.');
      return;
    }
    setAirtableSaving(true);
    setAirtableError(null);
    try {
      const res = await fetch(`${BASE}/api/crm/airtable/connect`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: accessToken.trim(), baseId: baseId.trim(), tableName: tableName.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (data.error) {
        setAirtableError(data.error);
      } else {
        setAirtableModal(false);
        await loadConnections();
      }
    } catch {
      setAirtableError('Connection failed. Check your credentials and try again.');
    } finally {
      setAirtableSaving(false);
    }
  }

  async function handleDisconnect(provider: string) {
    setActionLoading(provider);
    setError(null);
    try {
      await fetch(`${BASE}/api/crm/${provider}/disconnect`, { method: 'POST', credentials: 'include' });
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
      const res = await fetch(`${BASE}/api/crm/sync`, { method: 'POST', credentials: 'include' });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (data.error) setError(data.error);
      else await loadConnections();
    } catch {
      setError('Sync failed');
    } finally {
      setSyncLoading(false);
    }
  }

  const hasConnected = connections.some((c) => c.status === 'connected');

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-2">CRM Integration</h1>
      <p className="text-slate-600 text-sm mb-8">Connect your CRM to keep partner lists in sync automatically.</p>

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

      {/* How it works */}
      <div style={CARD}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">How it works</p>
        <div className="flex gap-6 flex-wrap">
          {[
            { step: '1', label: 'Connect', desc: 'Authorise your CRM account' },
            { step: '2', label: 'Sync contacts', desc: 'Contacts import as Sako partners' },
            { step: '3', label: 'Auto-updated', desc: 'Partners stay in sync automatically' },
          ].map((s) => (
            <div key={s.step} className="flex items-start gap-3 flex-1 min-w-[140px]">
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold"
                style={{ background: 'var(--color-brand-ink)', color: '#fff' }}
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
            style={{
              fontSize: 13,
              color: '#60A5FA',
              background: 'none',
              border: '1px solid rgba(96,165,250,0.3)',
              borderRadius: 6,
              padding: '6px 14px',
              cursor: 'pointer',
              opacity: syncLoading ? 0.6 : 1,
            }}
          >
            {syncLoading ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      )}

      {/* CRM platforms */}
      {loading ? (
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>Loading…</p>
      ) : (
        <div className="space-y-3">
          {CRM_DEFS.map((platform) => {
            const conn = getConnection(platform.id);
            const isConnected = conn?.status === 'connected';
            const isPending = conn?.status === 'pending';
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
                        background: isConnected
                          ? 'rgba(74,222,128,0.12)'
                          : isPending
                            ? 'rgba(251,191,36,0.12)'
                            : 'rgba(100,116,139,0.15)',
                        color: isConnected ? '#4ADE80' : isPending ? '#FCD34D' : '#64748B',
                      }}
                    >
                      {isConnected ? 'Connected' : isPending ? 'Pending setup' : 'Not connected'}
                    </span>
                    {platform.connectType === 'pat' && (
                      <span
                        className="text-xs px-1.5 py-0.5 rounded-full"
                        style={{ background: 'rgba(100,116,139,0.15)', color: '#94A3B8' }}
                      >
                        API key
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 truncate">{platform.description}</p>
                  {lastSynced && <p className="text-xs text-slate-500 mt-0.5">Last synced: {lastSynced}</p>}
                  {isPending && platform.id === 'notion' && (
                    <a
                      href="/settings/crm/notion/pick"
                      className="text-xs text-[var(--color-brand)] hover:text-[var(--color-brand-hover)] mt-0.5 block"
                    >
                      Select a Notion database →
                    </a>
                  )}
                </div>
                {isConnected ? (
                  <button
                    onClick={() => handleDisconnect(platform.id)}
                    disabled={busy}
                    className="text-xs text-red-600 hover:text-red-700 transition-colors shrink-0"
                    style={{
                      border: '1px solid #FECACA',
                      borderRadius: 6,
                      padding: '5px 10px',
                      background: 'none',
                      cursor: 'pointer',
                      opacity: busy ? 0.6 : 1,
                    }}
                  >
                    {busy ? '…' : 'Disconnect'}
                  </button>
                ) : isPending ? (
                  <div className="flex gap-2 shrink-0">
                    {platform.id === 'notion' && (
                      <a
                        href="/settings/crm/notion/pick"
                        className="text-xs font-medium"
                        style={{
                          background: 'var(--color-brand-ink)',
                          color: '#fff',
                          borderRadius: 6,
                          padding: '5px 12px',
                          textDecoration: 'none',
                        }}
                      >
                        Pick database
                      </a>
                    )}
                    <button
                      onClick={() => handleDisconnect(platform.id)}
                      className="text-xs text-slate-600"
                      style={{
                        border: '1px solid rgba(100,116,139,0.3)',
                        borderRadius: 6,
                        padding: '5px 10px',
                        background: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => handleConnect(platform)}
                    disabled={busy}
                    className="text-xs font-medium transition-colors shrink-0 disabled:opacity-50"
                    style={{
                      background: 'var(--color-brand-ink)',
                      color: '#fff',
                      borderRadius: 6,
                      padding: '5px 12px',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    {busy ? 'Connecting…' : 'Connect'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-slate-500 mt-6">
        Need a different integration?{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[var(--color-brand)] hover:text-[var(--color-brand-hover)]">
          Let us know →
        </a>
      </p>

      {/* Airtable PAT modal */}
      {airtableModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAirtableModal(false);
          }}
        >
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              borderRadius: 16,
              padding: 28,
              width: '100%',
              maxWidth: 480,
            }}
          >
            <h2 className="text-lg font-semibold mb-1">Connect Airtable</h2>
            <p className="text-xs text-slate-500 mb-6">
              Create a Personal Access Token in your{' '}
              <span className="text-slate-600">Airtable account → Developer hub → Personal access tokens</span>. Grant
              it <strong>data.records:read</strong> scope on the base you want to sync.
            </p>

            {airtableError && (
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
                {airtableError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Personal Access Token</label>
                <input
                  type="password"
                  placeholder="pat••••••••••••••••"
                  value={airtableForm.accessToken}
                  onChange={(e) => setAirtableForm((f) => ({ ...f, accessToken: e.target.value }))}
                  style={{
                    width: '100%',
                    background: 'var(--surface-raised)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 13,
                    color: 'inherit',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Base ID</label>
                <input
                  type="text"
                  placeholder="appXXXXXXXXXXXXXX"
                  value={airtableForm.baseId}
                  onChange={(e) => setAirtableForm((f) => ({ ...f, baseId: e.target.value }))}
                  style={{
                    width: '100%',
                    background: 'var(--surface-raised)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 13,
                    color: 'inherit',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <p className="text-xs text-slate-500 mt-1">Found in airtable.com/appXXX in your base URL.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Table name</label>
                <input
                  type="text"
                  placeholder="Contacts"
                  value={airtableForm.tableName}
                  onChange={(e) => setAirtableForm((f) => ({ ...f, tableName: e.target.value }))}
                  style={{
                    width: '100%',
                    background: 'var(--surface-raised)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 13,
                    color: 'inherit',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <p className="text-xs text-slate-500 mt-1">The table must have a "Name" or "Full Name" column.</p>
              </div>
            </div>

            <div className="flex gap-3 mt-6 justify-end">
              <button
                onClick={() => setAirtableModal(false)}
                style={{
                  fontSize: 13,
                  color: '#94A3B8',
                  background: 'none',
                  border: '1px solid rgba(100,116,139,0.3)',
                  borderRadius: 8,
                  padding: '8px 16px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleAirtableSave}
                disabled={airtableSaving}
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  background: 'var(--color-brand-ink)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '8px 18px',
                  cursor: 'pointer',
                  opacity: airtableSaving ? 0.7 : 1,
                }}
              >
                {airtableSaving ? 'Verifying…' : 'Connect'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
