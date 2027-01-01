'use client';

import { useState, useEffect } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { ShowMore } from '@/components/ShowMore';
import { Btn, Card, EmptyState, Note, PageHead, Pill, Select, Table, type Tone } from '@/components/ui';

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

const ACTION_TONES: Record<string, Tone> = {
  'org.suspend': 'bad',
  'org.unsuspend': 'good',
  'trial.reset': 'warn',
  'trial.extend': 'warn',
};

const ACTOR_LABELS: Record<string, { label: string; tone: Tone }> = {
  superadmin: { label: 'Super Admin', tone: 'warn' },
  admin: { label: 'System Admin', tone: 'idle' },
};

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

function StateBox({ title, value, tone }: { title: string; value: unknown; tone: 'ui-err' | 'ui-ok' }) {
  return (
    <div>
      <div className="ui-sub" style={{ fontWeight: 700, marginBottom: 4 }}>
        {title}
      </div>
      <pre className={`ui-mono ${tone}`} style={{ margin: 0, padding: 10, overflow: 'auto', background: '#FAF9F7' }}>
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function EntryDetail({ entry }: { entry: AuditEntry }) {
  return (
    <tr>
      <td colSpan={5} style={{ background: '#FDFCFB' }}>
        <div className="ui-cols" style={{ margin: 0 }}>
          {entry.beforeState != null && <StateBox title="Before" value={entry.beforeState} tone="ui-err" />}
          {entry.afterState != null && <StateBox title="After" value={entry.afterState} tone="ui-ok" />}
        </div>
        {entry.targetId && (
          <div className="ui-mono ui-sub" style={{ marginTop: 8 }}>
            {entry.targetType}: {entry.targetId}
          </div>
        )}
      </td>
    </tr>
  );
}

function EntryRow(p: { entry: AuditEntry; open: boolean; onToggle: () => void }) {
  const { entry } = p;
  const actor = ACTOR_LABELS[entry.actorRole] ?? { label: 'Admin (env)', tone: 'good' as Tone };
  const when = new Date(entry.createdAt);
  return (
    <>
      <tr className="ui-tr">
        <td className="ui-num">
          {when.toLocaleDateString()}
          <div className="ui-sub">{when.toLocaleTimeString()}</div>
        </td>
        <td>
          <Pill tone={ACTION_TONES[entry.action] ?? 'idle'}>{actionLabel(entry.action)}</Pill>
        </td>
        <td>
          <div style={{ fontWeight: 600 }}>{entry.targetName ?? '—'}</div>
          {entry.reason && <div className="ui-sub">“{entry.reason}”</div>}
        </td>
        <td>
          <Pill tone={actor.tone}>{actor.label}</Pill>
          {entry.actorEmail && <div className="ui-sub">{entry.actorEmail}</div>}
        </td>
        <td>
          <Btn small variant="secondary" aria-expanded={p.open} onClick={p.onToggle}>
            {p.open ? 'Hide details' : 'Details'}
          </Btn>
        </td>
      </tr>
      {p.open && <EntryDetail entry={entry} />}
    </>
  );
}

function Filters(p: {
  action: string;
  actor: string;
  options: { actions: string[]; actors: string[] };
  loading: boolean;
  onAction: (v: string) => void;
  onActor: (v: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <Select aria-label="Action" style={{ width: 200 }} value={p.action} onChange={(e) => p.onAction(e.target.value)}>
        <option value="">All actions</option>
        {p.options.actions.map((a) => (
          <option key={a} value={a}>
            {actionLabel(a)}
          </option>
        ))}
      </Select>
      <Select aria-label="Actor" style={{ width: 200 }} value={p.actor} onChange={(e) => p.onActor(e.target.value)}>
        <option value="">All actors</option>
        {p.options.actors.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </Select>
      <Btn variant="secondary" disabled={p.loading} onClick={p.onRefresh}>
        {p.loading ? 'Loading…' : 'Refresh'}
      </Btn>
    </div>
  );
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

  const filtered = !!(filterAction || filterActor);
  return (
    <div className="ui-page">
      <PageHead title="Audit log">Append-only record of all admin panel actions. Never shown to customers.</PageHead>
      <div style={{ marginBottom: 16 }}>
        <Filters
          action={filterAction}
          actor={filterActor}
          options={options}
          loading={loading}
          onAction={setFilterAction}
          onActor={setFilterActor}
          onRefresh={() => {
            list.reload();
            setOptionsTry((n) => n + 1);
          }}
        />
      </div>
      {filtered && (
        <p className="ui-sub" style={{ margin: '0 0 12px' }}>
          {list.total === null ? 'Filtered.' : `${list.total} matching entries.`}{' '}
          <Btn
            small
            variant="secondary"
            onClick={() => {
              setFilterAction('');
              setFilterActor('');
            }}
          >
            Clear filters
          </Btn>
        </p>
      )}
      <Note message={error ? { ok: false, text: error } : null} />
      <Note
        message={
          optionsError
            ? { ok: false, text: 'The lists of actions and people could not be loaded. Press Refresh to try again.' }
            : null
        }
      />
      <Card>
        {entries.length === 0 && !loading ? (
          <EmptyState title={filtered ? 'No entries match these filters' : 'No audit log entries yet'}>
            {filtered
              ? 'Try adjusting or clearing the filters above.'
              : 'Admin actions will appear here as they happen.'}
          </EmptyState>
        ) : (
          <Table headers={['When', 'Action', 'Target', 'Who', '']}>
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} open={expanded === entry.id} onToggle={() => toggle(entry.id)} />
            ))}
          </Table>
        )}
      </Card>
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
