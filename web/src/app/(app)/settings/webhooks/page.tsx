'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSpace } from '../../../../contexts/SpaceContext';

type WebhookEvent =
  | 'announcement.sent'
  | 'announcement.failed'
  | 'announcement.approved'
  | 'ack.received'
  | 'reminder.fired'
  | 'channel.disconnected';

const ALL_EVENTS: { value: WebhookEvent; label: string; desc: string }[] = [
  { value: 'announcement.sent', label: 'Announcement sent', desc: 'When an announcement is delivered to all channels' },
  { value: 'announcement.failed', label: 'Announcement failed', desc: 'When one or more channels fail to deliver' },
  { value: 'announcement.approved', label: 'Announcement approved', desc: 'When an announcement passes approval' },
  { value: 'ack.received', label: 'Confirmation received', desc: 'When a partner confirms an announcement' },
  { value: 'reminder.fired', label: 'Reminder fired', desc: 'When a reminder run completes' },
  { value: 'channel.disconnected', label: 'Channel disconnected', desc: 'When a channel loses its connection' },
];

type WebhookSub = {
  id: string;
  name: string;
  url: string;
  events: string[];
  secret: string;
  lastTriggeredAt: string | null;
  createdAt: string;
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

export default function WebhooksPage() {
  const { activeSpaceId, activeSpace } = useSpace();
  const [webhooks, setWebhooks] = useState<WebhookSub[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const spaceNow = useRef(activeSpaceId);
  spaceNow.current = activeSpaceId;
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newEvents, setNewEvents] = useState<Set<WebhookEvent>>(new Set(['announcement.sent', 'announcement.failed']));
  const [newSecret, setNewSecret] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [revealSecret, setRevealSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [testMsg, setTestMsg] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!activeSpaceId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setShowForm(false);
    setLoadError('');
    setNextCursor(null);
    setMoreError('');
    apiReq<{ webhooks: WebhookSub[]; nextCursor: string | null }>(`/api/webhooks?spaceId=${activeSpaceId}`)
      .then((r) => {
        if (cancelled) return;
        setWebhooks(r.webhooks);
        setNextCursor(r.nextCursor);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setWebhooks([]);
        setLoadError(err instanceof Error ? err.message : 'Could not load webhooks.');
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [activeSpaceId]);

  async function showMore() {
    if (!nextCursor) return;
    const asked = activeSpaceId;
    setLoadingMore(true);
    setMoreError('');
    try {
      const r = await apiReq<{ webhooks: WebhookSub[]; nextCursor: string | null }>(
        `/api/webhooks?spaceId=${asked}&cursor=${encodeURIComponent(nextCursor)}`,
      );
      if (spaceNow.current !== asked) return;
      setWebhooks((prev) => {
        const have = new Set(prev.map((w) => w.id));
        return [...prev, ...r.webhooks.filter((w) => !have.has(w.id))];
      });
      setNextCursor(r.nextCursor);
    } catch (err) {
      if (spaceNow.current === asked)
        setMoreError(err instanceof Error ? err.message : 'Could not load more webhooks.');
    } finally {
      setLoadingMore(false);
    }
  }

  function toggleEvent(ev: WebhookEvent) {
    setNewEvents((prev) => {
      const next = new Set(prev);
      next.has(ev) ? next.delete(ev) : next.add(ev);
      return next;
    });
  }

  async function handleCreate() {
    if (!newName.trim() || !newUrl.trim() || newEvents.size === 0) return;
    setCreating(true);
    setCreateError('');
    try {
      const res = await apiReq<{ webhook: WebhookSub }>('/api/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          spaceId: activeSpaceId,
          name: newName,
          url: newUrl,
          events: [...newEvents],
          ...(newSecret && { secret: newSecret }),
        }),
      });
      setWebhooks((prev) => [...prev, res.webhook]);
      setRevealSecret(res.webhook.secret);
      setShowForm(false);
      setNewName('');
      setNewUrl('');
      setNewSecret('');
      setNewEvents(new Set(['announcement.sent', 'announcement.failed']));
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create webhook');
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    await apiReq(`/api/webhooks/${id}`, { method: 'DELETE' }).catch(() => {});
    setWebhooks((prev) => prev.filter((w) => w.id !== id));
  }

  async function handleTest(id: string) {
    try {
      const res = await apiReq<{ message: string }>(`/api/webhooks/${id}/test`, { method: 'POST' });
      setTestMsg((prev) => ({ ...prev, [id]: res.message }));
      setTimeout(
        () =>
          setTestMsg((prev) => {
            const n = { ...prev };
            delete n[id];
            return n;
          }),
        4000,
      );
    } catch {
      setTestMsg((prev) => ({ ...prev, [id]: 'Test failed' }));
    }
  }

  function copy(text: string, key: string) {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(key);
        setTimeout(() => setCopied(null), 2000);
      })
      .catch(() => {});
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
          <h1 className="text-2xl font-bold mb-1">
            {activeSpace ? `Webhooks in ${activeSpace.name}` : 'Outbound Webhooks'}
          </h1>
          <p className="text-slate-600 text-sm">
            Send what happens in this Space to your own systems as it happens. Each Space has its own webhooks.
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm(true);
            setRevealSecret(null);
          }}
          className="text-sm px-4 py-2 rounded-lg font-medium shrink-0"
          style={{ background: 'var(--color-brand-ink)', color: '#fff' }}
        >
          + Add webhook
        </button>
      </div>

      {/* Secret reveal after creation */}
      {revealSecret && (
        <div
          style={{
            ...card,
            marginBottom: 20,
            borderColor: 'var(--color-success)',
            background: 'var(--color-success-light)',
          }}
        >
          <p className="text-sm font-semibold text-green-700 mb-1">Webhook created — save your signing secret</p>
          <p className="text-xs text-slate-600 mb-3">
            This secret is shown once. Use it to verify the HMAC-SHA256 signature on the{' '}
            <code>X-ChannelOps-Signature</code> header.
          </p>
          <div className="flex items-center gap-2">
            <code
              className="text-xs flex-1 rounded px-3 py-2 truncate"
              style={{ background: 'var(--color-surface-subtle)', color: 'var(--color-text)' }}
            >
              {revealSecret}
            </code>
            <button
              onClick={() => copy(revealSecret, 'secret')}
              className="text-xs px-3 py-2 rounded shrink-0"
              style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
            >
              {copied === 'secret' ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <button onClick={() => setRevealSecret(null)} className="text-xs text-slate-500 mt-3 hover:text-slate-900">
            I've saved it — dismiss
          </button>
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <div style={{ ...card, marginBottom: 20 }}>
          <p className="text-sm font-semibold mb-4">New webhook</p>
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-xs text-slate-600 block mb-1">Name</label>
              <input
                style={input}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="My monitoring system"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600 block mb-1">URL</label>
              <input
                style={input}
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://your-system.example.com/hooks/channelops"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600 block mb-2">Events</label>
              <div className="flex flex-col gap-1.5">
                {ALL_EVENTS.map((ev) => (
                  <label key={ev.value} className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newEvents.has(ev.value)}
                      onChange={() => toggleEvent(ev.value)}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-sm">{ev.label}</p>
                      <p className="text-xs text-slate-500">{ev.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-600 block mb-1">
                Signing secret (optional — we'll generate one)
              </label>
              <input
                style={input}
                value={newSecret}
                onChange={(e) => setNewSecret(e.target.value)}
                placeholder="Leave blank to auto-generate"
              />
            </div>
            {createError && <p className="text-xs text-red-600">{createError}</p>}
            <div className="flex gap-2">
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim() || !newUrl.trim() || newEvents.size === 0}
                className="text-sm px-4 py-2 rounded-lg font-medium disabled:opacity-50"
                style={{ background: 'var(--color-brand-ink)', color: '#fff' }}
              >
                {creating ? 'Creating…' : 'Create webhook'}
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

      {/* Webhooks list */}
      {loading ? (
        <p className="text-slate-500 text-sm">Loading…</p>
      ) : loadError ? (
        <p className="text-sm" style={{ color: 'var(--color-error)' }}>
          {loadError}
        </p>
      ) : webhooks.length === 0 ? (
        <div style={card} className="text-center py-12">
          <p className="text-3xl mb-3">🔗</p>
          <p className="text-sm font-medium mb-1">No webhooks yet</p>
          <p className="text-xs text-slate-500">Add a webhook to receive real-time events in your own systems.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {webhooks.map((wh) => (
            <div key={wh.id} style={card}>
              <div className="flex items-start justify-between gap-4 mb-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{wh.name}</p>
                  <p className="text-xs text-slate-500 truncate">{wh.url}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Link
                    href={`/settings/webhooks/${wh.id}/deliveries`}
                    className="text-xs px-2 py-1 rounded"
                    style={{ border: '1px solid var(--surface-border)', color: 'inherit', textDecoration: 'none' }}
                  >
                    Delivery log
                  </Link>
                  <button
                    onClick={() => handleTest(wh.id)}
                    className="text-xs px-2 py-1 rounded"
                    style={{ border: '1px solid var(--surface-border)' }}
                  >
                    Send test
                  </button>
                  <button onClick={() => handleDelete(wh.id)} className="text-xs text-red-600 hover:text-red-700">
                    Delete
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-1">
                {wh.events.map((ev) => (
                  <span
                    key={ev}
                    className="text-xs px-2 py-0.5 rounded"
                    style={{ background: 'var(--color-surface-subtle)', color: 'var(--color-text-secondary)' }}
                  >
                    {ev}
                  </span>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Last triggered: {wh.lastTriggeredAt ? new Date(wh.lastTriggeredAt).toLocaleString() : 'Never'}
              </p>
              {testMsg[wh.id] && <p className="text-xs text-green-700 mt-1">{testMsg[wh.id]}</p>}
            </div>
          ))}
          {moreError && <p className="text-xs text-red-600">{moreError}</p>}
          {nextCursor && (
            <button
              onClick={showMore}
              disabled={loadingMore}
              className="text-sm px-4 py-2 rounded-lg self-start disabled:opacity-50"
              style={{ border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}
            >
              {loadingMore ? 'Loading…' : 'Show more'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
