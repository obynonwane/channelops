'use client';

import { useEffect, useState } from 'react';
import { segments as api, type Segment, type SegmentRule, type Space } from '../../../lib/api';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';
import { WhatIsThis } from '../../../components/WhatIsThis';
import { PageContainer } from '../../../components/PageContainer';
import ShowMore from '../../../components/ShowMore';
import { usePagedList } from '../../../lib/use-paged-list';

const FIELD_OPTIONS = [
  { value: 'name', label: 'Partner name' },
  { value: 'tags', label: 'Tags' },
];

const OP_OPTIONS: { value: SegmentRule['op']; label: string }[] = [
  { value: 'is', label: 'is exactly' },
  { value: 'is_not', label: 'is not' },
  { value: 'contains', label: 'contains' },
  { value: 'starts_with', label: 'starts with' },
  { value: 'is_set', label: 'is set' },
  { value: 'is_not_set', label: 'is not set' },
];

const needsValue = (op: string) => !['is_set', 'is_not_set'].includes(op);

function RuleRow({
  rule,
  onChange,
  onRemove,
}: {
  rule: SegmentRule;
  onChange: (r: SegmentRule) => void;
  onRemove: () => void;
}) {
  const inp: React.CSSProperties = {
    padding: '6px 10px',
    border: '1px solid var(--color-border)',
    borderRadius: 6,
    fontSize: 13,
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
  };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <select value={rule.field} onChange={(e) => onChange({ ...rule, field: e.target.value })} style={inp}>
        {FIELD_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select
        value={rule.op}
        onChange={(e) => onChange({ ...rule, op: e.target.value as SegmentRule['op'] })}
        style={inp}
      >
        {OP_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {needsValue(rule.op) && (
        <input
          value={rule.value ?? ''}
          onChange={(e) => onChange({ ...rule, value: e.target.value })}
          placeholder="value"
          style={{ ...inp, minWidth: 120 }}
        />
      )}
      <button
        onClick={onRemove}
        style={{
          background: 'none',
          border: 'none',
          color: '#ef4444',
          cursor: 'pointer',
          fontSize: 18,
          lineHeight: 1,
          padding: '0 4px',
        }}
      >
        ×
      </button>
    </div>
  );
}

function SegmentModal({
  spaceId,
  segment,
  onClose,
  onSaved,
}: {
  spaceId: string;
  segment: Segment | null;
  onClose: () => void;
  onSaved: (s: Segment) => void;
}) {
  const [name, setName] = useState(segment?.name ?? '');
  const [rules, setRules] = useState<SegmentRule[]>(segment?.rules ?? [{ field: 'name', op: 'contains', value: '' }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [count, setCount] = useState<number | null>(null);

  function updateRule(i: number, r: SegmentRule) {
    setRules((prev) => prev.map((row, idx) => (idx === i ? r : row)));
    setCount(null);
  }
  function removeRule(i: number) {
    setRules((prev) => prev.filter((_, idx) => idx !== i));
    setCount(null);
  }
  function addRule() {
    setRules((prev) => [...prev, { field: 'name', op: 'contains', value: '' }]);
    setCount(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      let saved: Segment;
      if (segment) {
        const res = await api.update(spaceId, segment.id, { name: name.trim(), rules });
        saved = res.segment as Segment;
      } else {
        const res = await api.create(spaceId, { name: name.trim(), rules });
        saved = res.segment as Segment;
      }
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save segment.');
      setSaving(false);
    }
  }

  async function handlePreview() {
    if (!segment) return;
    try {
      const res = await api.evaluate(spaceId, segment.id);
      setCount(res.count ?? res.partnerIds.length);
    } catch {
      /* ignore */
    }
  }

  const overlay: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 50,
    background: 'rgba(0,0,0,0.5)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };
  const box: React.CSSProperties = {
    width: '100%',
    maxWidth: 520,
    borderRadius: 12,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    padding: '28px 28px 24px',
  };

  return (
    <div
      style={overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{segment ? 'Edit segment' : 'New segment'}</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              fontSize: 18,
            }}
          >
            ×
          </button>
        </div>
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--color-text-secondary)',
                display: 'block',
                marginBottom: 6,
              }}
            >
              Segment name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. VIP partners"
              required
              style={{
                width: '100%',
                padding: '8px 12px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                fontSize: 14,
                background: 'var(--color-surface)',
                color: 'var(--color-text)',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', marginBottom: 10 }}>
              Rules — partners match ALL conditions
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {rules.map((rule, i) => (
                <RuleRow key={i} rule={rule} onChange={(r) => updateRule(i, r)} onRemove={() => removeRule(i)} />
              ))}
            </div>
            <button
              type="button"
              onClick={addRule}
              style={{
                marginTop: 10,
                background: 'none',
                border: '1px dashed var(--color-border)',
                borderRadius: 6,
                padding: '6px 14px',
                fontSize: 13,
                cursor: 'pointer',
                color: 'var(--color-text-secondary)',
              }}
            >
              + Add condition
            </button>
          </div>

          {segment && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={handlePreview}
                style={{
                  padding: '6px 14px',
                  border: '1px solid var(--color-border)',
                  borderRadius: 6,
                  background: 'var(--color-surface)',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Preview match count
              </button>
              {count !== null && (
                <span style={{ fontSize: 13, color: 'var(--color-brand)', fontWeight: 600 }}>
                  {count} partners matched
                </span>
              )}
            </div>
          )}

          {error && <p style={{ color: '#ef4444', fontSize: 13, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 16px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                background: 'var(--color-surface)',
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '8px 16px',
                background: 'var(--color-brand-ink)',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                fontSize: 14,
                cursor: 'pointer',
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? 'Saving…' : 'Save segment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SegmentsPage() {
  const { activeSpaceId, joinedSpaces } = useSpace();
  const [spaceId, setSpaceId] = useState('');
  const [modal, setModal] = useState<'new' | Segment | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    if (activeSpaceId) setSpaceId(activeSpaceId);
    else if (joinedSpaces[0]) setSpaceId(joinedSpaces[0].id);
  }, [activeSpaceId, joinedSpaces]);

  const list = usePagedList<Segment>(
    async (cursor) => {
      const res = await api.list(spaceId, { cursor });
      return { items: res.segments, nextCursor: res.nextCursor, total: res.total };
    },
    spaceId,
    Boolean(spaceId),
  );
  const segmentList = list.rows;
  const loading = list.loading;
  const loadError = list.failed && segmentList.length === 0 ? 'Could not load segments. Refresh to try again.' : '';

  async function handleDelete(id: string) {
    if (!confirm('Delete this segment? This cannot be undone.')) return;
    setDeleting(id);
    try {
      await api.delete(spaceId, id);
      await list.refresh();
    } finally {
      setDeleting(null);
    }
  }

  function handleSaved() {
    void list.refresh();
    setModal(null);
  }

  return (
    <PageContainer>
      <PageHeader
        title="Segments"
        optional
        action={
          spaceId ? (
            <button
              onClick={() => setModal('new')}
              style={{
                padding: '8px 16px',
                background: 'var(--color-brand-ink)',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              New segment
            </button>
          ) : undefined
        }
      />
      <WhatIsThis line="A segment is a saved filter over your partners, for example everyone tagged 'validators'.">
        <p style={{ margin: '0 0 8px' }}>
          Choose Edit on a segment, then Preview match count, to see how many partners match right now.
        </p>
        <p style={{ margin: 0 }}>
          A segment does not send anything. Announcements go to channels: Everyone, Audiences or Specific channels.
        </p>
      </WhatIsThis>

      {joinedSpaces.length > 1 && (
        <div style={{ marginBottom: 16 }}>
          <select
            value={spaceId}
            onChange={(e) => setSpaceId(e.target.value)}
            style={{
              padding: '6px 12px',
              border: '1px solid var(--color-border)',
              borderRadius: 6,
              fontSize: 13,
              background: 'var(--color-surface)',
              color: 'var(--color-text)',
            }}
          >
            {joinedSpaces.map((s: Space) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {loadError && (
        <div
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderRadius: 8,
            background: 'rgba(248,113,113,0.08)',
            border: '1px solid rgba(248,113,113,0.2)',
            fontSize: 13,
            color: '#f87171',
          }}
        >
          {loadError}
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
          <div
            style={{
              width: 24,
              height: 24,
              border: '3px solid var(--color-border)',
              borderTopColor: 'var(--color-brand)',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }}
          />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : segmentList.length === 0 && !loadError ? (
        <EmptyState
          icon="◎"
          message="Create a segment to see which partners match a filter, such as everyone tagged 'validators'."
          action={
            spaceId ? (
              <button
                onClick={() => setModal('new')}
                style={{
                  padding: '8px 16px',
                  background: 'var(--color-brand-ink)',
                  color: 'white',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Create first segment
              </button>
            ) : undefined
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {segmentList.map((seg) => (
            <div
              key={seg.id}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{seg.name}</div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 3 }}>
                  {seg.rules.length} condition{seg.rules.length !== 1 ? 's' : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setModal(seg)}
                  style={{
                    padding: '6px 14px',
                    border: '1px solid var(--color-border)',
                    borderRadius: 6,
                    background: 'var(--color-surface)',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(seg.id)}
                  disabled={deleting === seg.id}
                  style={{
                    padding: '6px 14px',
                    border: '1px solid #fca5a5',
                    borderRadius: 6,
                    background: '#fff5f5',
                    color: '#dc2626',
                    fontSize: 13,
                    cursor: 'pointer',
                    opacity: deleting === seg.id ? 0.6 : 1,
                  }}
                >
                  {deleting === seg.id ? '…' : 'Delete'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <ShowMore
        shown={segmentList.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        failed={list.failed && segmentList.length > 0}
        noun="segments"
        onMore={() => void list.loadMore()}
        onRetry={() => void list.retry()}
      />

      {modal && spaceId && (
        <SegmentModal
          spaceId={spaceId}
          segment={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      )}
    </PageContainer>
  );
}
