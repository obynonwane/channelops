'use client';

import { useEffect, useState } from 'react';
import { spaces, type Space } from '../../../../lib/api';

type TriggerSource = 'pagerduty' | 'incident_io' | 'datadog' | 'grafana' | 'github' | 'webhook';

type AgentTrigger = {
  id: string;
  name: string;
  source: string;
  spaceId: string;
  webhookUrl: string;
  autoApprove: boolean;
  lastFiredAt: string | null;
  createdAt: string;
};

const SOURCE_META: Record<TriggerSource, { label: string; emoji: string; instructions: string }> = {
  pagerduty: {
    label: 'PagerDuty',
    emoji: '🔔',
    instructions: 'In PagerDuty → Services → Webhooks, add the URL below as a V3 webhook.',
  },
  incident_io: {
    label: 'incident.io',
    emoji: '🚨',
    instructions: 'In incident.io → Settings → Integrations → Webhooks, add the URL below.',
  },
  datadog: {
    label: 'Datadog',
    emoji: '📊',
    instructions: 'In Datadog → Integrations → Webhooks, create a new webhook with the URL below.',
  },
  grafana: {
    label: 'Grafana',
    emoji: '📈',
    instructions: 'In Grafana → Alerting → Contact points, add a Webhook contact point with the URL below.',
  },
  github: {
    label: 'GitHub',
    emoji: '🐙',
    instructions: 'In your GitHub repo → Settings → Webhooks, add the URL below. Subscribe to relevant events.',
  },
  webhook: {
    label: 'Custom webhook',
    emoji: '🪝',
    instructions:
      'Send a POST request to the URL below with a JSON body. ChannelOps will draft an announcement from the payload.',
  },
};

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function apiReq<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export default function AgentTriggersPage() {
  const [triggers, setTriggers] = useState<AgentTrigger[]>([]);
  const [spaceList, setSpaceList] = useState<Space[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSource, setNewSource] = useState<TriggerSource>('pagerduty');
  const [newSpaceId, setNewSpaceId] = useState('');
  const [newAutoApprove, setNewAutoApprove] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [newlyCreated, setNewlyCreated] = useState<AgentTrigger | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([apiReq<{ triggers: AgentTrigger[] }>('/api/agent-triggers'), spaces.list()])
      .then(([t, s]) => {
        setTriggers(t.triggers);
        setSpaceList(s.spaces);
        if (s.spaces.length > 0 && s.spaces[0]) setNewSpaceId(s.spaces[0].id);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate() {
    if (!newName.trim() || !newSpaceId) return;
    setCreating(true);
    setCreateError('');
    try {
      const res = await apiReq<{ trigger: AgentTrigger }>('/api/agent-triggers', {
        method: 'POST',
        body: JSON.stringify({ name: newName, source: newSource, spaceId: newSpaceId, autoApprove: newAutoApprove }),
      });
      setTriggers((prev) => [...prev, res.trigger]);
      setNewlyCreated(res.trigger);
      setShowForm(false);
      setNewName('');
      setNewAutoApprove(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create trigger');
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    await apiReq(`/api/agent-triggers/${id}`, { method: 'DELETE' }).catch(() => {});
    setTriggers((prev) => prev.filter((t) => t.id !== id));
    if (newlyCreated?.id === id) setNewlyCreated(null);
  }

  function copyUrl(url: string, id: string) {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(id);
        setTimeout(() => setCopied(null), 2000);
      })
      .catch(() => {});
  }

  function maskUrl(url: string) {
    try {
      const u = new URL(url);
      return `${u.protocol}//${u.host.slice(0, 12)}.../${url.split('/').pop()}`;
    } catch {
      return url;
    }
  }

  const card: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--surface-border)',
    borderRadius: 12,
    padding: 20,
  };

  const input: React.CSSProperties = {
    width: '100%',
    padding: '7px 11px',
    border: '1px solid var(--color-border)',
    borderRadius: 6,
    fontSize: 13,
    background: 'transparent',
    color: 'inherit',
    outline: 'none',
    fontFamily: 'inherit',
    boxSizing: 'border-box',
  };

  return (
    <div className="max-w-2xl">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold mb-1">Agent Triggers</h1>
          <p className="text-slate-600 text-sm">Automatically draft announcements when external systems alert.</p>
        </div>
        <button
          onClick={() => {
            setShowForm(true);
            setNewlyCreated(null);
          }}
          className="text-sm px-4 py-2 rounded-lg font-medium shrink-0"
          style={{ background: 'var(--color-brand)', color: '#fff' }}
        >
          + Add trigger
        </button>
      </div>

      {/* Info banner */}
      <div
        className="rounded-lg p-4 mb-6 text-sm"
        style={{
          background: 'var(--color-info-light)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-text)',
        }}
      >
        Starter plan includes 1 trigger rule.{' '}
        <a href="/settings/billing" style={{ color: 'var(--color-info)', textDecoration: 'underline' }}>
          Upgrade to Pro
        </a>{' '}
        for unlimited rules.
      </div>

      {/* Newly created success */}
      {newlyCreated && (
        <div
          style={{
            ...card,
            marginBottom: 20,
            borderColor: 'var(--color-success)',
            background: 'var(--color-success-light)',
          }}
        >
          <p className="text-sm font-semibold text-green-700 mb-2">
            {SOURCE_META[newlyCreated.source as TriggerSource]?.emoji ?? '🪝'} Trigger created — copy the webhook URL
            into {SOURCE_META[newlyCreated.source as TriggerSource]?.label}
          </p>
          <p className="text-xs text-slate-600 mb-3">
            {SOURCE_META[newlyCreated.source as TriggerSource]?.instructions}
          </p>
          <div className="flex items-center gap-2">
            <code
              className="text-xs flex-1 rounded px-3 py-2 truncate"
              style={{ background: 'var(--color-surface-subtle)', color: 'var(--color-text)' }}
            >
              {newlyCreated.webhookUrl}
            </code>
            <button
              onClick={() => copyUrl(newlyCreated.webhookUrl, newlyCreated.id + '-new')}
              className="text-xs px-3 py-2 rounded shrink-0"
              style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
            >
              {copied === newlyCreated.id + '-new' ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <div style={{ ...card, marginBottom: 20 }}>
          <p className="text-sm font-semibold mb-4">New trigger</p>
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-xs text-slate-600 block mb-1">Name</label>
              <input
                style={input}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Production alert → partner notice"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600 block mb-1">Source</label>
              <select style={input} value={newSource} onChange={(e) => setNewSource(e.target.value as TriggerSource)}>
                {(Object.entries(SOURCE_META) as [TriggerSource, { label: string; emoji: string }][]).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.emoji} {v.label}
                  </option>
                ))}
              </select>
            </div>
            {spaceList.length > 0 && (
              <div>
                <label className="text-xs text-slate-600 block mb-1">Space</label>
                <select style={input} value={newSpaceId} onChange={(e) => setNewSpaceId(e.target.value)}>
                  {spaceList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={newAutoApprove}
                onChange={(e) => setNewAutoApprove(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="text-sm">Auto-approve drafts</p>
                {newAutoApprove && (
                  <p className="text-xs text-amber-700 mt-0.5">⚠ Messages will be sent without human review.</p>
                )}
              </div>
            </label>
            {createError && <p className="text-xs text-red-600">{createError}</p>}
            <div className="flex gap-2">
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim()}
                className="text-sm px-4 py-2 rounded-lg font-medium disabled:opacity-50"
                style={{ background: 'var(--color-brand)', color: '#fff' }}
              >
                {creating ? 'Creating…' : 'Create trigger'}
              </button>
              <button
                onClick={() => setShowForm(false)}
                className="text-sm px-4 py-2 rounded-lg text-slate-600"
                style={{ border: '1px solid var(--surface-border)' }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Triggers list */}
      {loading ? (
        <p className="text-slate-500 text-sm">Loading…</p>
      ) : triggers.length === 0 ? (
        <div style={card} className="text-center py-12">
          <p className="text-3xl mb-3">🪝</p>
          <p className="text-sm font-medium mb-1">No triggers yet</p>
          <p className="text-xs text-slate-500">
            Connect an alerting tool to auto-draft announcements when alerts fire.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {triggers.map((trigger) => {
            const meta = SOURCE_META[trigger.source as TriggerSource];
            return (
              <div key={trigger.id} style={card} className="flex items-start gap-4">
                <span className="text-2xl shrink-0">{meta?.emoji ?? '🪝'}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-medium">{trigger.name}</p>
                    <span
                      className="text-xs px-2 py-0.5 rounded-full font-medium"
                      style={
                        trigger.autoApprove
                          ? { background: 'var(--color-warning-light)', color: 'var(--color-text)' }
                          : { background: 'var(--color-surface-subtle)', color: 'var(--color-text-secondary)' }
                      }
                    >
                      {trigger.autoApprove ? 'Auto-approve' : 'Requires approval'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mb-2">
                    {meta?.label} · Last fired:{' '}
                    {trigger.lastFiredAt ? new Date(trigger.lastFiredAt).toLocaleString() : 'Never'}
                  </p>
                  <div className="flex items-center gap-2">
                    <code
                      className="text-xs rounded px-2 py-1 flex-1 truncate"
                      style={{
                        background: 'var(--color-surface-subtle)',
                        color: 'var(--color-text-secondary)',
                        maxWidth: 280,
                      }}
                      title={trigger.webhookUrl}
                    >
                      {maskUrl(trigger.webhookUrl)}
                    </code>
                    <button
                      onClick={() => copyUrl(trigger.webhookUrl, trigger.id)}
                      className="text-xs px-2 py-1 rounded shrink-0"
                      style={{ border: '1px solid var(--surface-border)' }}
                    >
                      {copied === trigger.id ? 'Copied!' : 'Copy URL'}
                    </button>
                  </div>
                </div>
                <button
                  onClick={() => handleDelete(trigger.id)}
                  className="text-xs text-red-600 hover:text-red-700 shrink-0"
                >
                  Delete
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
