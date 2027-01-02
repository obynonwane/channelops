'use client';

import { useState, useEffect } from 'react';

interface SlaConfig {
  id: string;
  name: string;
  responseTimeMinutes: number;
  priority: 'urgent' | 'normal' | 'low' | 'all';
  active: boolean;
  createdAt: string;
}

interface SlaBreach {
  id: string;
  configId?: string;
  conversationId?: string;
  breachedAt: string;
  resolvedAt?: string;
  responseTimeMinutes?: number;
}

const priorityLabel = (p: string) => {
  if (p === 'all') return 'All conversations';
  return p.charAt(0).toUpperCase() + p.slice(1) + ' priority';
};

const formatDuration = (m: number) => {
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h ${m % 60 > 0 ? `${m % 60}m` : ''}`.trim();
  return `${Math.floor(m / 1440)}d`;
};

export default function SlaPage() {
  const [configs, setConfigs] = useState<SlaConfig[]>([]);
  const [breaches, setBreaches] = useState<SlaBreach[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [responseTime, setResponseTime] = useState('60');
  const [priority, setPriority] = useState<'urgent' | 'normal' | 'low' | 'all'>('urgent');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const api = process.env.NEXT_PUBLIC_API_URL ?? '';

  async function load() {
    setLoading(true);
    try {
      const [cfgRes, brRes] = await Promise.all([
        fetch(`${api}/api/sla/configs`, { credentials: 'include' }),
        fetch(`${api}/api/sla/breaches`, { credentials: 'include' }),
      ]);
      if (cfgRes.ok) {
        const j = (await cfgRes.json()) as { data: SlaConfig[] };
        setConfigs(j.data);
      }
      if (brRes.ok) {
        const j = (await brRes.json()) as { data: SlaBreach[] };
        setBreaches(j.data.slice(0, 20));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`${api}/api/sla/configs`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, responseTimeMinutes: parseInt(responseTime), priority }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to create SLA');
      } else {
        setShowForm(false);
        setName('');
        setResponseTime('60');
        setPriority('urgent');
        await load();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function toggle(cfg: SlaConfig) {
    await fetch(`${api}/api/sla/configs/${cfg.id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !cfg.active }),
    });
    await load();
  }

  async function remove(id: string) {
    if (!confirm('Delete this SLA rule?')) return;
    await fetch(`${api}/api/sla/configs/${id}`, { method: 'DELETE', credentials: 'include' });
    await load();
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>SLA Tracking</h1>
      <p style={{ color: '#6b7280', marginBottom: 32 }}>
        Set response-time targets for partner conversations. When a conversation breaches its target, operators are
        alerted via the configured channels.
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>SLA rules</h2>
        <button
          onClick={() => setShowForm(!showForm)}
          style={{
            padding: '7px 14px',
            background: 'var(--color-brand-ink)',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          + New rule
        </button>
      </div>

      {showForm && (
        <div
          style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24, marginBottom: 20 }}
        >
          <form onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Rule name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Urgent — 1 hour response"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #e5e7eb',
                  borderRadius: 6,
                  fontSize: 14,
                }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>
                  Response target (minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={responseTime}
                  onChange={(e) => setResponseTime(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #e5e7eb',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Apply to</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as typeof priority)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #e5e7eb',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                >
                  <option value="urgent">Urgent priority</option>
                  <option value="normal">Normal priority</option>
                  <option value="low">Low priority</option>
                  <option value="all">All conversations</option>
                </select>
              </div>
            </div>
            {error && <p style={{ color: '#dc2626', fontSize: 14 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: '8px 20px',
                  background: 'var(--color-brand-ink)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.6 : 1,
                }}
              >
                {submitting ? 'Creating…' : 'Create rule'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                style={{
                  padding: '8px 16px',
                  background: '#f3f4f6',
                  border: 'none',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24, marginBottom: 24 }}>
        {loading ? (
          <p style={{ color: '#9ca3af', fontSize: 14 }}>Loading…</p>
        ) : configs.length === 0 ? (
          <p style={{ color: '#9ca3af', fontSize: 14 }}>No SLA rules yet. Create one above.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {configs.map((cfg) => (
              <div
                key={cfg.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: 14,
                  border: '1px solid #e5e7eb',
                  borderRadius: 8,
                  opacity: cfg.active ? 1 : 0.5,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 2 }}>{cfg.name}</div>
                  <div style={{ fontSize: 13, color: '#6b7280' }}>
                    {priorityLabel(cfg.priority)} · Target: {formatDuration(cfg.responseTimeMinutes)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    onClick={() => toggle(cfg)}
                    style={{
                      padding: '5px 12px',
                      background: cfg.active ? '#f3f4f6' : '#dcfce7',
                      color: cfg.active ? '#374151' : '#16a34a',
                      border: 'none',
                      borderRadius: 5,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    {cfg.active ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    onClick={() => remove(cfg.id)}
                    style={{
                      padding: '5px 10px',
                      background: '#fff',
                      border: '1px solid #fca5a5',
                      color: '#dc2626',
                      borderRadius: 5,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>Recent breaches</h2>
        {loading ? (
          <p style={{ color: '#9ca3af', fontSize: 14 }}>Loading…</p>
        ) : breaches.length === 0 ? (
          <p style={{ color: '#16a34a', fontSize: 14 }}>✓ No SLA breaches in the last 30 days.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #f3f4f6', textAlign: 'left' }}>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Breached at</th>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Response time</th>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Resolved</th>
              </tr>
            </thead>
            <tbody>
              {breaches.map((b) => (
                <tr key={b.id} style={{ borderBottom: '1px solid #f9fafb' }}>
                  <td style={{ padding: '10px 0' }}>{new Date(b.breachedAt).toLocaleString()}</td>
                  <td style={{ padding: '10px 0' }}>
                    {b.responseTimeMinutes ? formatDuration(b.responseTimeMinutes) : '—'}
                  </td>
                  <td style={{ padding: '10px 0', color: b.resolvedAt ? '#16a34a' : '#dc2626' }}>
                    {b.resolvedAt ? new Date(b.resolvedAt).toLocaleString() : 'Unresolved'}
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
