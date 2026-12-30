'use client';

import { useState, useEffect } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { ShowMore } from '@/components/ShowMore';

type AuditEntry = {
  id: string;
  actorRole: string;
  actorEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetName: string | null;
  beforeState: unknown;
  afterState: unknown;
  reason: string | null;
  createdAt: string;
};

const ACTION_LABELS: Record<string, string> = {
  'org.update': 'Org updated',
  'org.suspend': 'Org suspended',
  'org.unsuspend': 'Suspension removed',
  'trial.extend': 'Trial extended',
  'trial.reset': 'Trial reset',
  'plan_config.update': 'Plan config updated',
};

const ACTION_COLORS: Record<string, string> = {
  'org.suspend': '#DC2626',
  'org.unsuspend': '#059669',
  'trial.reset': '#8b5cf6',
  'trial.extend': '#3b82f6',
};

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

function actionColor(action: string) {
  return ACTION_COLORS[action] ?? '#555';
}

export default function AuditLogPage() {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filterAction, setFilterAction] = useState('');
  const [filterActor, setFilterActor] = useState('');
  const [optionsError, setOptionsError] = useState(false);
  const [optionsTry, setOptionsTry] = useState(0);
  const [options, setOptions] = useState<{ actions: string[]; actors: string[] }>({ actions: [], actors: [] });

  const params = new URLSearchParams();
  if (filterAction) params.set('action', filterAction);
  if (filterActor) params.set('actor', filterActor);
  if (filterAction) params.set('exact', 'true');
  const query = params.toString();
  const list = usePagedFetch<AuditEntry>(`/admin/audit-log${query ? `?${query}` : ''}`, 'entries');
  const { rows: entries, loading, error } = list;

  useEffect(() => {
    adminFetch<{ actions: string[]; actors: string[] }>('/admin/audit-log/options')
      .then((o) => {
        setOptions(o);
        setOptionsError(false);
      })
      .catch(() => setOptionsError(true));
  }, [optionsTry]);

  const toggle = (id: string) => setExpanded((prev) => (prev === id ? null : id));

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ marginBottom: '1.25rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Audit log</h1>
            <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
              Append-only record of all admin panel actions. Never shown to customers.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={filterAction}
              onChange={(e) => setFilterAction(e.target.value)}
              style={{ padding: '0.4rem 0.6rem', border: '1px solid #D1CEC9', borderRadius: 6, fontSize: 12 }}
            >
              <option value="">All actions</option>
              {options.actions.map((a) => (
                <option key={a} value={a}>
                  {actionLabel(a)}
                </option>
              ))}
            </select>
            <select
              value={filterActor}
              onChange={(e) => setFilterActor(e.target.value)}
              style={{ padding: '0.4rem 0.6rem', border: '1px solid #D1CEC9', borderRadius: 6, fontSize: 12 }}
            >
              <option value="">All actors</option>
              {options.actors.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                list.reload();
                setOptionsTry((n) => n + 1);
              }}
              disabled={loading}
              style={{
                padding: '0.45rem 1rem',
                background: '#C84000',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </div>
        {(filterAction || filterActor) && (
          <div style={{ marginTop: '0.5rem', fontSize: 12, color: '#6B7280' }}>
            {list.total === null ? 'Filtered.' : `${list.total} matching entries.`}{' '}
            <button
              onClick={() => {
                setFilterAction('');
                setFilterActor('');
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#C84000',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 600,
                padding: 0,
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {error && <p style={{ color: '#C84000', fontSize: 13, marginBottom: '1rem' }}>{error}</p>}
      {optionsError && (
        <p style={{ color: '#C84000', fontSize: 13, marginBottom: '1rem' }}>
          The lists of actions and people could not be loaded. Press Refresh to try again.
        </p>
      )}

      <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
        {entries.length === 0 && !loading ? (
          <div style={{ padding: '3rem 2rem', textAlign: 'center', color: '#aaa' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>📋</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#555', marginBottom: 4 }}>
              {filterAction || filterActor ? 'No entries match these filters' : 'No audit log entries yet'}
            </div>
            <div style={{ fontSize: 12 }}>
              {filterAction || filterActor
                ? 'Try adjusting or clearing the filters above.'
                : 'Admin actions will appear here as they happen.'}
            </div>
          </div>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} style={{ borderBottom: '1px solid #E5E3DF', padding: '0.85rem 1.25rem' }}>
              <div
                style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', cursor: 'pointer' }}
                onClick={() => toggle(entry.id)}
              >
                {/* Timestamp + actor */}
                <div style={{ fontSize: 11, color: '#aaa', whiteSpace: 'nowrap', minWidth: 140 }}>
                  <div>{new Date(entry.createdAt).toLocaleDateString()}</div>
                  <div>{new Date(entry.createdAt).toLocaleTimeString()}</div>
                </div>

                {/* Action badge */}
                <div style={{ minWidth: 160 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: actionColor(entry.action),
                      background: `${actionColor(entry.action)}15`,
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    {actionLabel(entry.action)}
                  </span>
                </div>

                {/* Target */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  {entry.targetName && (
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: '#0F0E0C',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {entry.targetName}
                    </div>
                  )}
                  {entry.reason && <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>"{entry.reason}"</div>}
                </div>

                {/* Actor */}
                <div style={{ textAlign: 'right', minWidth: 120 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      padding: '2px 7px',
                      borderRadius: 20,
                      background:
                        entry.actorRole === 'superadmin'
                          ? '#C84000'
                          : entry.actorRole === 'admin'
                            ? '#374151'
                            : '#10b981',
                      color: '#fff',
                      whiteSpace: 'nowrap',
                      display: 'inline-block',
                    }}
                  >
                    {entry.actorRole === 'superadmin'
                      ? 'Super Admin'
                      : entry.actorRole === 'admin'
                        ? 'System Admin'
                        : 'Admin (env)'}
                  </span>
                  {entry.actorEmail && (
                    <div
                      style={{
                        fontSize: 10,
                        color: '#aaa',
                        marginTop: 2,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 120,
                      }}
                    >
                      {entry.actorEmail}
                    </div>
                  )}
                </div>

                <span style={{ fontSize: 16, color: '#ccc', userSelect: 'none', marginLeft: 4 }}>
                  {expanded === entry.id ? '▲' : '▼'}
                </span>
              </div>

              {/* Expanded state diff */}
              {expanded === entry.id && (
                <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px dashed #E5E3DF' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    {entry.beforeState != null && (
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#888', marginBottom: 4 }}>Before</div>
                        <pre
                          style={{
                            fontSize: 11,
                            background: '#F9F8F6',
                            border: '1px solid #E5E3DF',
                            borderRadius: 5,
                            padding: '0.5rem',
                            margin: 0,
                            overflow: 'auto',
                            color: '#DC2626',
                          }}
                        >
                          {JSON.stringify(entry.beforeState, null, 2)}
                        </pre>
                      </div>
                    )}
                    {entry.afterState != null && (
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#888', marginBottom: 4 }}>After</div>
                        <pre
                          style={{
                            fontSize: 11,
                            background: '#F9F8F6',
                            border: '1px solid #E5E3DF',
                            borderRadius: 5,
                            padding: '0.5rem',
                            margin: 0,
                            overflow: 'auto',
                            color: '#059669',
                          }}
                        >
                          {JSON.stringify(entry.afterState, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                  {entry.targetId && (
                    <div style={{ fontSize: 11, color: '#aaa', marginTop: 6, fontFamily: 'monospace' }}>
                      {entry.targetType}: {entry.targetId}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
      <ShowMore
        shown={entries.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        onMore={() => void list.loadMore()}
      />
    </div>
  );
}
