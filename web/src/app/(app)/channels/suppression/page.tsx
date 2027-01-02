'use client';

import { useEffect, useState } from 'react';
import { suppression, type BlockItem } from '../../../../lib/api';
import ShowMore from '../../../../components/ShowMore';
import { usePagedList } from '../../../../lib/use-paged-list';

type Reason = 'unsubscribe' | 'bounce' | 'complaint' | 'manual' | 'stop';

type SuppressionItem = BlockItem & { reason: Reason | null };

const REASON_LABELS: Record<Reason, string> = {
  unsubscribe: 'Unsubscribed',
  bounce: 'Hard bounce',
  complaint: 'Marked as spam',
  manual: 'Manual',
  stop: 'STOP reply',
};

const REASON_COLORS: Record<Reason, string> = {
  unsubscribe: 'var(--color-text-secondary)',
  bounce: 'var(--color-error)',
  complaint: 'var(--color-error)',
  manual: 'var(--color-text-secondary)',
  stop: 'var(--color-warning)',
};

function SuppressionRow(props: { item: SuppressionItem; removing: boolean; onRemove: (id: string) => void }) {
  const { item, removing, onRemove } = props;
  const r = item.reason ?? 'manual';
  return (
    <tr style={{ borderBottom: '1px solid var(--surface-border)' }}>
      <td className="px-4 py-3 font-mono text-sm">{item.identifier}</td>
      <td className="px-4 py-3 text-slate-600 text-sm">{item.platform ?? '—'}</td>
      <td className="px-4 py-3">
        <span
          className="text-xs px-2 py-0.5 rounded-full font-medium"
          style={{ background: `${REASON_COLORS[r as Reason]}22`, color: REASON_COLORS[r as Reason] }}
        >
          {REASON_LABELS[r as Reason] ?? r}
        </span>
      </td>
      <td className="px-4 py-3 text-slate-600 text-xs">{new Date(item.createdAt).toLocaleDateString()}</td>
      <td className="px-4 py-3">
        <button
          onClick={() => onRemove(item.id)}
          disabled={removing}
          className="text-xs text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
        >
          {removing ? 'Removing…' : 'Remove'}
        </button>
      </td>
    </tr>
  );
}

function Filters(props: {
  draft: string;
  reason: string;
  onDraft: (text: string) => void;
  onReason: (reason: string) => void;
}) {
  const box = { background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--color-text)' };
  return (
    <div className="flex flex-wrap gap-2 mb-4">
      <input
        type="search"
        aria-label="Search suppression list"
        placeholder="Search by address or number"
        maxLength={100}
        value={props.draft}
        onChange={(e) => props.onDraft(e.target.value)}
        className="rounded-lg px-3 py-2 text-sm"
        style={{ ...box, maxWidth: 280, width: '100%' }}
      />
      <select
        aria-label="Reason"
        value={props.reason}
        onChange={(e) => props.onReason(e.target.value)}
        className="rounded-lg px-3 py-2 text-sm"
        style={box}
      >
        <option value="">All reasons</option>
        {(Object.keys(REASON_LABELS) as Reason[]).map((value) => (
          <option key={value} value={value}>
            {REASON_LABELS[value]}
          </option>
        ))}
      </select>
    </div>
  );
}

const CARD: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--surface-border)',
  borderRadius: 12,
};

function SuppressionBody(props: {
  loading: boolean;
  items: SuppressionItem[];
  failed: boolean;
  narrowed: boolean;
  removingId: string | null;
  onRemove: (id: string) => void;
}) {
  const { loading, items, failed, narrowed, removingId, onRemove } = props;
  const card = CARD;
  return (
    <>
      {loading ? (
        <p className="text-slate-500 text-sm">Loading…</p>
      ) : items.length === 0 && failed ? null : items.length === 0 ? (
        <div style={{ ...card, padding: 48, textAlign: 'center' }}>
          <p className="text-slate-600 text-sm">
            {narrowed ? 'Nothing matches. Clear the search or the reason.' : 'No suppressed identifiers.'}
          </p>
          {!narrowed && <p className="text-slate-500 text-xs mt-1">Entries removed from sends will appear here.</p>}
        </div>
      ) : (
        <div style={card}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--surface-border)' }}>
                {['Identifier', 'Platform', 'Reason', 'Added', ''].map((h) => (
                  <th
                    key={h}
                    className="text-left px-4 py-3 text-xs font-medium text-slate-500 uppercase tracking-wide"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <SuppressionRow key={item.id} item={item} removing={removingId === item.id} onRemove={onRemove} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const SEARCH_WAIT_MS = 250;

export default function SuppressionPage() {
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [filterReason, setFilterReason] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [platform, setPlatform] = useState('');
  const [reason, setReason] = useState<Reason>('manual');
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [removeError, setRemoveError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQ(draft.trim()), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const list = usePagedList<SuppressionItem>(async (cursor) => {
    const d = await suppression.list({ q, reason: filterReason, cursor });
    return { items: d.items as SuppressionItem[], nextCursor: d.nextCursor, total: d.total };
  }, `${q}|${filterReason}`);
  const items = list.rows;
  const loading = list.loading;
  const narrowed = q !== '' || filterReason !== '';

  async function handleAdd() {
    if (!identifier.trim()) return;
    setSaving(true);
    setError('');
    try {
      await suppression.add({
        identifier: identifier.trim(),
        reason,
        ...(platform.trim() && { platform: platform.trim() }),
      });
      void list.refresh();
      setShowForm(false);
      setIdentifier('');
      setPlatform('');
      setReason('manual');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add to suppression list');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(id: string) {
    setRemovingId(id);
    setRemoveError('');
    try {
      await suppression.remove(id);
      list.removeWhere((row) => row.id === id);
    } catch {
      setRemoveError('Could not remove that entry. It is still on the list. Try again.');
    } finally {
      setRemovingId(null);
    }
  }

  const card: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--surface-border)',
    borderRadius: 12,
  };

  return (
    <div className="p-8 max-w-3xl">
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold mb-1">Suppression List</h1>
          <p className="text-slate-600 text-sm">Channels and contacts that will not receive messages.</p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setError('');
          }}
          className="text-sm px-4 py-2 rounded-lg font-medium shrink-0 transition-colors"
          style={{ background: 'var(--color-brand-ink)', color: '#fff' }}
        >
          {showForm ? 'Cancel' : '+ Add to suppression list'}
        </button>
      </div>

      {/* Info banner */}
      <div
        className="rounded-xl p-4 mb-6 flex gap-3 items-start"
        style={{ background: 'var(--color-warning-light)', border: '1px solid var(--color-border)' }}
      >
        <span className="text-amber-700 shrink-0">ℹ</span>
        <p className="text-sm text-amber-800">
          Suppressed identifiers are excluded from all sends and reminders. Remove them from this list to re-enable.
        </p>
      </div>

      {/* Add form */}
      {showForm && (
        <div style={{ ...card, padding: 20, marginBottom: 24 }}>
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Add to suppression list</p>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Identifier</label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Channel ID, email, phone, or external ID"
                className="w-full rounded-lg px-3 py-2 text-sm"
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--surface-border)',
                  color: 'var(--color-text)',
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Platform (optional)</label>
              <input
                type="text"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                placeholder="slack, telegram, email, sms…"
                className="w-full rounded-lg px-3 py-2 text-sm"
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--surface-border)',
                  color: 'var(--color-text)',
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as Reason)}
                className="rounded-lg px-3 py-2 text-sm"
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--surface-border)',
                  color: 'var(--color-text)',
                }}
              >
                <option value="manual">Manual</option>
                <option value="unsubscribe">Unsubscribed</option>
                <option value="bounce">Hard bounce</option>
                <option value="stop">STOP reply</option>
              </select>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button
              onClick={handleAdd}
              disabled={saving || !identifier.trim()}
              className="text-sm px-4 py-2 rounded-lg font-medium disabled:opacity-50 transition-colors"
              style={{ background: 'var(--color-brand-ink)', color: '#fff' }}
            >
              {saving ? 'Adding…' : 'Add to suppression list'}
            </button>
          </div>
        </div>
      )}

      <Filters draft={draft} reason={filterReason} onDraft={setDraft} onReason={setFilterReason} />

      {/* Table */}
      {removeError && <p className="text-xs text-red-600 mb-3">{removeError}</p>}
      <SuppressionBody
        loading={loading}
        items={items}
        failed={list.failed}
        narrowed={narrowed}
        removingId={removingId}
        onRemove={handleRemove}
      />
      <ShowMore
        shown={items.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        failed={list.failed}
        noun="suppressed identifiers"
        onMore={() => void list.loadMore()}
        onRetry={() => void list.retry()}
      />
    </div>
  );
}
