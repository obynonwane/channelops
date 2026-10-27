'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { endpointMonitors, type EndpointMonitor } from '../../../../lib/api';
import { PageHeader } from '../../../../components/PageHeader';

const STATUS_COLORS: Record<string, { dot: string; label: string; bg: string; text: string }> = {
  up:      { dot: '#4ADE80', label: 'Up',      bg: 'rgba(74,222,128,0.1)',  text: '#4ADE80' },
  down:    { dot: '#F87171', label: 'Down',    bg: 'rgba(248,113,113,0.1)', text: '#F87171' },
  paused:  { dot: '#94A3B8', label: 'Paused',  bg: 'rgba(148,163,184,0.1)', text: '#94A3B8' },
  pending: { dot: '#FBBF24', label: 'Pending', bg: 'rgba(251,191,36,0.1)',  text: '#FBBF24' },
};

type CreateForm = {
  name: string;
  url: string;
  method: 'GET' | 'HEAD' | 'POST';
  intervalSeconds: number;
  expectedStatus: number;
  alertContacts: string;
  failThreshold: number;
};

const DEFAULT_FORM: CreateForm = {
  name: '',
  url: '',
  method: 'GET',
  intervalSeconds: 60,
  expectedStatus: 200,
  alertContacts: '',
  failThreshold: 2,
};

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_COLORS[status] ?? STATUS_COLORS['pending']!;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 4,
      background: meta.bg, color: meta.text,
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: meta.dot, flexShrink: 0 }} />
      {meta.label}
    </span>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--color-border)' }}>
          <div className="skeleton" style={{ width: 60, height: 20, borderRadius: 4 }} />
          <div style={{ flex: 1 }}><div className="skeleton" style={{ width: '40%', height: 13, marginBottom: 5 }} /><div className="skeleton" style={{ width: '25%', height: 11 }} /></div>
          <div className="skeleton" style={{ width: 80, height: 13 }} />
          <div className="skeleton" style={{ width: 50, height: 13 }} />
        </div>
      ))}
    </>
  );
}

function MonitorRow({ monitor, onToggle, onDelete }: { monitor: EndpointMonitor; onToggle: () => void; onDelete: () => void }) {
  const meta = STATUS_COLORS[monitor.status] ?? STATUS_COLORS['pending']!;
  const isPaused = monitor.status === 'paused';

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px',
      borderBottom: '1px solid var(--color-border)',
      transition: 'background 0.1s',
    }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'var(--color-surface-subtle)'; }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
    >
      <StatusBadge status={monitor.status} />

      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {monitor.name}
        </p>
        <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {monitor.url}
        </p>
      </div>

      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 1px' }}>
          {monitor.lastResponseMs != null ? `${monitor.lastResponseMs}ms` : '—'}
        </p>
        <p style={{ fontSize: 11, color: 'var(--color-text-disabled)', margin: 0 }}>
          Every {monitor.intervalSeconds}s
        </p>
      </div>

      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <button
          onClick={onToggle}
          style={{
            fontSize: 12, padding: '4px 10px', borderRadius: 5, cursor: 'pointer',
            background: 'transparent', border: '1px solid var(--color-border)',
            color: 'var(--color-text-secondary)',
          }}
        >
          {isPaused ? 'Resume' : 'Pause'}
        </button>
        <button
          onClick={onDelete}
          style={{
            fontSize: 12, padding: '4px 8px', borderRadius: 5, cursor: 'pointer',
            background: 'transparent', border: '1px solid rgba(239,68,68,0.3)',
            color: '#F87171',
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

export default function EndpointMonitorsPage() {
  const [monitors, setMonitors] = useState<EndpointMonitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CreateForm>(DEFAULT_FORM);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    endpointMonitors.list()
      .then(r => setMonitors(r.monitors))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.url.trim()) return;
    setCreating(true);
    setError('');
    try {
      const contacts = form.alertContacts.split(',').map(s => s.trim()).filter(Boolean);
      const { monitor } = await endpointMonitors.create({
        name: form.name.trim(),
        url: form.url.trim(),
        method: form.method,
        intervalSeconds: form.intervalSeconds,
        expectedStatus: form.expectedStatus,
        failThreshold: form.failThreshold,
        ...(contacts.length > 0 && { alertContacts: contacts }),
        alertOnRecovery: true,
      });
      setMonitors(prev => [monitor, ...prev]);
      setShowForm(false);
      setForm(DEFAULT_FORM);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create monitor');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(monitor: EndpointMonitor) {
    try {
      const result = monitor.status === 'paused'
        ? await endpointMonitors.resume(monitor.id)
        : await endpointMonitors.pause(monitor.id);
      setMonitors(prev => prev.map(m => m.id === monitor.id ? result.monitor : m));
    } catch { /* ignore */ }
  }

  async function handleDelete(id: string) {
    try {
      await endpointMonitors.delete(id);
      setMonitors(prev => prev.filter(m => m.id !== id));
    } catch { /* ignore */ }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '7px 11px', border: '1px solid var(--color-border)',
    borderRadius: 6, fontSize: 13, background: 'var(--color-surface)',
    color: 'var(--color-text)', outline: 'none',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: 12, fontWeight: 500,
    color: 'var(--color-text-secondary)', marginBottom: 5,
  };

  return (
    <div style={{ padding: 32, maxWidth: 860 }}>
      <PageHeader
        title="Endpoint Monitors"
        description="Track uptime and latency for your critical URLs. Get alerted when something goes down."
        action={
          <button
            onClick={() => { setShowForm(v => !v); setError(''); }}
            className="btn btn-primary"
          >
            {showForm ? 'Cancel' : '+ Add monitor'}
          </button>
        }
      />

      {/* Create form */}
      {showForm && (
        <div className="card" style={{ padding: 20, marginBottom: 24 }}>
          <p style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            New monitor
          </p>
          <form onSubmit={handleCreate}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={labelStyle}>Name</label>
                <input
                  value={form.name}
                  onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="Production API"
                  style={inputStyle}
                  autoFocus
                />
              </div>
              <div>
                <label style={labelStyle}>URL</label>
                <input
                  value={form.url}
                  onChange={e => setForm(p => ({ ...p, url: e.target.value }))}
                  placeholder="https://api.example.com/health"
                  type="url"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Method</label>
                <select
                  value={form.method}
                  onChange={e => setForm(p => ({ ...p, method: e.target.value as CreateForm['method'] }))}
                  style={inputStyle}
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                  <option value="POST">POST</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Expected status</label>
                <input
                  type="number"
                  min={100}
                  max={599}
                  value={form.expectedStatus}
                  onChange={e => setForm(p => ({ ...p, expectedStatus: Number(e.target.value) }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Check interval (seconds)</label>
                <input
                  type="number"
                  min={30}
                  max={3600}
                  value={form.intervalSeconds}
                  onChange={e => setForm(p => ({ ...p, intervalSeconds: Number(e.target.value) }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Fail threshold (alerts after N failures)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={form.failThreshold}
                  onChange={e => setForm(p => ({ ...p, failThreshold: Number(e.target.value) }))}
                  style={inputStyle}
                />
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Alert emails (comma-separated, optional)</label>
              <input
                value={form.alertContacts}
                onChange={e => setForm(p => ({ ...p, alertContacts: e.target.value }))}
                placeholder="ops@example.com, on-call@example.com"
                type="text"
                style={inputStyle}
              />
            </div>
            {error && (
              <p style={{ fontSize: 12, color: 'var(--color-error)', marginBottom: 10 }}>{error}</p>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="submit"
                disabled={creating || !form.name.trim() || !form.url.trim()}
                className="btn btn-primary"
              >
                {creating ? 'Creating…' : 'Create monitor'}
              </button>
              <button
                type="button"
                onClick={() => { setShowForm(false); setForm(DEFAULT_FORM); setError(''); }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Info banner */}
      <div style={{
        marginBottom: 20, padding: '10px 14px', borderRadius: 6,
        background: 'var(--color-info-light)', border: '1px solid rgba(2,132,199,0.2)',
        fontSize: 12, color: 'var(--color-text-secondary)',
        display: 'flex', alignItems: 'flex-start', gap: 8,
      }}>
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="var(--color-info)" strokeWidth="1.5" style={{ flexShrink: 0, marginTop: 1 }}>
          <circle cx="8" cy="8" r="6.5" />
          <path d="M8 7v5M8 5h.01" strokeLinecap="round" />
        </svg>
        <span>
          Monitors run every 30–3600 seconds from the worker service.
          Alerts fire after the configured number of consecutive failures (default: 2) and again on recovery.
          Check the <Link href="/settings/notifications" style={{ color: 'var(--color-info)', textDecoration: 'none' }}>Notifications</Link> page to receive alerts.
        </span>
      </div>

      {/* Monitor list */}
      <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 14, padding: '10px 20px',
          borderBottom: '1px solid var(--color-border)',
          background: 'var(--color-surface-subtle)',
        }}>
          {['Status', 'Monitor', 'Response', 'Actions'].map((h, i) => (
            <span key={h} style={{
              fontSize: 11, fontWeight: 500, color: 'var(--color-text-secondary)',
              textTransform: 'uppercase', letterSpacing: '0.05em',
              flex: i === 1 ? 1 : undefined,
              flexShrink: i !== 1 ? 0 : undefined,
            }}>
              {h}
            </span>
          ))}
        </div>

        {loading ? (
          <SkeletonRows />
        ) : monitors.length === 0 ? (
          <div style={{ padding: '52px 32px', textAlign: 'center' }}>
            <div style={{
              width: 44, height: 44, borderRadius: '50%',
              background: 'var(--color-surface-subtle)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 16px',
            }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-disabled)" strokeWidth="1.5">
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)', marginBottom: 6 }}>
              No monitors yet
            </p>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', maxWidth: 320, margin: '0 auto 20px' }}>
              Add a URL to monitor its uptime and response time. Get alerted when it goes down.
            </p>
            <button
              onClick={() => setShowForm(true)}
              className="btn btn-primary"
            >
              Add your first monitor
            </button>
          </div>
        ) : (
          monitors.map(monitor => (
            <MonitorRow
              key={monitor.id}
              monitor={monitor}
              onToggle={() => handleToggle(monitor)}
              onDelete={() => handleDelete(monitor.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
