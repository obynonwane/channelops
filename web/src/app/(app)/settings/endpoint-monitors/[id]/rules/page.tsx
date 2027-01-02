'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function apiReq<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: res.statusText }))) as { error?: string };
    throw new Error(err.error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

type Condition = {
  id: string;
  field: 'status_code' | 'response_time_ms' | 'body_contains' | 'consecutive_failures';
  operator: 'eq' | 'neq' | 'gt' | 'lt' | 'contains' | 'not_contains';
  value: string;
};

type Destination = {
  id: string;
  type: 'announce_partner' | 'announce_channel' | 'create_ticket' | 'email';
  config: Record<string, unknown>;
};

type Rule = {
  id: string;
  name: string;
  enabled: boolean;
  stopOnMatch: boolean;
  cooldownMinutes: number;
  conditions: Condition[];
  destinations: Destination[];
};

const FIELD_LABELS: Record<string, string> = {
  status_code: 'Status code',
  response_time_ms: 'Response time (ms)',
  body_contains: 'Body contains',
  consecutive_failures: 'Consecutive failures',
};

const OP_LABELS: Record<string, string> = {
  eq: '=',
  neq: '≠',
  gt: '>',
  lt: '<',
  contains: 'contains',
  not_contains: 'does not contain',
};

const DEST_LABELS: Record<string, string> = {
  announce_partner: 'Announce to partner',
  announce_channel: 'Announce to channel',
  create_ticket: 'Create ticket (Linear/Jira)',
  email: 'Send email',
};

const inp: React.CSSProperties = {
  width: '100%',
  padding: '7px 11px',
  border: '1px solid #E0DDD7',
  borderRadius: 6,
  fontSize: 13,
  background: '#fff',
  color: '#0F0E0C',
  outline: 'none',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};
const sel: React.CSSProperties = { ...inp };
const lbl: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 500,
  color: '#6B6560',
  marginBottom: 5,
};
const btn = (variant: 'primary' | 'secondary' | 'danger' = 'primary'): React.CSSProperties => ({
  padding: '7px 16px',
  borderRadius: 6,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: 'inherit',
  border: 'none',
  ...(variant === 'primary'
    ? { background: 'var(--color-brand-ink)', color: '#fff' }
    : variant === 'danger'
      ? { background: '#fff', color: '#DC2626', border: '1px solid #FECACA' }
      : { background: '#fff', color: '#0F0E0C', border: '1px solid #E0DDD7' }),
});

type ConditionForm = Omit<Condition, 'id'>;
type DestForm = Omit<Destination, 'id'> & { configStr: string };

const EMPTY_COND: ConditionForm = { field: 'status_code', operator: 'neq', value: '200' };
const EMPTY_DEST: DestForm = { type: 'email', config: {}, configStr: '{"to":"ops@example.com"}' };

function RuleForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Rule;
  onSave: (data: {
    name: string;
    enabled: boolean;
    stopOnMatch: boolean;
    cooldownMinutes: number;
    conditions: ConditionForm[];
    destinations: DestForm[];
  }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [stopOnMatch, setStopOnMatch] = useState(initial?.stopOnMatch ?? false);
  const [cooldown, setCooldown] = useState(String(initial?.cooldownMinutes ?? 60));
  const [conditions, setConditions] = useState<ConditionForm[]>(
    initial?.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })) ?? [{ ...EMPTY_COND }],
  );
  const [destinations, setDestinations] = useState<DestForm[]>(
    initial?.destinations.map((d) => ({
      type: d.type,
      config: d.config,
      configStr: JSON.stringify(d.config, null, 2),
    })) ?? [{ ...EMPTY_DEST }],
  );
  const [destErrors, setDestErrors] = useState<(string | null)[]>([null]);

  function addCond() {
    setConditions((prev) => [...prev, { ...EMPTY_COND }]);
  }
  function removeCond(i: number) {
    setConditions((prev) => prev.filter((_, j) => j !== i));
  }
  function setCond<K extends keyof ConditionForm>(i: number, k: K, v: ConditionForm[K]) {
    setConditions((prev) => prev.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  }

  function addDest() {
    setDestinations((prev) => [...prev, { ...EMPTY_DEST }]);
    setDestErrors((prev) => [...prev, null]);
  }
  function removeDest(i: number) {
    setDestinations((prev) => prev.filter((_, j) => j !== i));
    setDestErrors((prev) => prev.filter((_, j) => j !== i));
  }
  function setDestType(i: number, type: DestForm['type']) {
    setDestinations((prev) => prev.map((d, j) => (j === i ? { ...d, type } : d)));
  }
  function setDestConfig(i: number, raw: string) {
    setDestinations((prev) => prev.map((d, j) => (j === i ? { ...d, configStr: raw } : d)));
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      setDestinations((prev) => prev.map((d, j) => (j === i ? { ...d, config: parsed, configStr: raw } : d)));
      setDestErrors((prev) => prev.map((e, j) => (j === i ? null : e)));
    } catch {
      setDestErrors((prev) => prev.map((e, j) => (j === i ? 'Invalid JSON' : e)));
    }
  }

  function handleSubmit() {
    const hasJsonError = destErrors.some((e) => e !== null);
    if (hasJsonError) return;
    onSave({
      name,
      enabled,
      stopOnMatch,
      cooldownMinutes: parseInt(cooldown) || 60,
      conditions,
      destinations,
    });
  }

  return (
    <div style={{ background: '#F7F6F3', border: '1px solid #E0DDD7', borderRadius: 10, padding: '20px 22px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
        <div style={{ gridColumn: '1/-1' }}>
          <label style={lbl}>Rule name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} style={inp} placeholder="e.g. Alert on 5xx" />
        </div>
        <div>
          <label style={lbl}>Cooldown (minutes)</label>
          <input
            type="number"
            min={0}
            max={10080}
            value={cooldown}
            onChange={(e) => setCooldown(e.target.value)}
            style={inp}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 18 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Enabled
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={stopOnMatch} onChange={(e) => setStopOnMatch(e.target.checked)} />
            Stop on match (skip remaining rules)
          </label>
        </div>
      </div>

      {/* Conditions */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C' }}>Conditions (all must match)</span>
          <button onClick={addCond} style={{ ...btn('secondary'), padding: '4px 10px', fontSize: 12 }}>
            + Add
          </button>
        </div>
        {conditions.map((cond, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: 2 }}>
              {i === 0 && <label style={lbl}>Field</label>}
              <select
                value={cond.field}
                onChange={(e) => setCond(i, 'field', e.target.value as ConditionForm['field'])}
                style={sel}
              >
                <option value="status_code">Status code</option>
                <option value="response_time_ms">Response time (ms)</option>
                <option value="body_contains">Body contains</option>
                <option value="consecutive_failures">Consecutive failures</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              {i === 0 && <label style={lbl}>Operator</label>}
              <select
                value={cond.operator}
                onChange={(e) => setCond(i, 'operator', e.target.value as ConditionForm['operator'])}
                style={sel}
              >
                <option value="eq">=</option>
                <option value="neq">≠</option>
                <option value="gt">&gt;</option>
                <option value="lt">&lt;</option>
                <option value="contains">contains</option>
                <option value="not_contains">does not contain</option>
              </select>
            </div>
            <div style={{ flex: 2 }}>
              {i === 0 && <label style={lbl}>Value</label>}
              <input
                value={cond.value}
                onChange={(e) => setCond(i, 'value', e.target.value)}
                style={inp}
                placeholder="200"
              />
            </div>
            {conditions.length > 1 && (
              <button onClick={() => removeCond(i)} style={{ ...btn('danger'), padding: '7px 10px', marginBottom: 0 }}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Destinations */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C' }}>Destinations</span>
          <button onClick={addDest} style={{ ...btn('secondary'), padding: '4px 10px', fontSize: 12 }}>
            + Add
          </button>
        </div>
        {destinations.map((dest, i) => (
          <div
            key={i}
            style={{
              background: '#fff',
              border: '1px solid #E0DDD7',
              borderRadius: 8,
              padding: '12px 14px',
              marginBottom: 8,
            }}
          >
            <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <label style={lbl}>Type</label>
                <select
                  value={dest.type}
                  onChange={(e) => setDestType(i, e.target.value as DestForm['type'])}
                  style={sel}
                >
                  <option value="email">Send email</option>
                  <option value="announce_partner">Announce to partner</option>
                  <option value="announce_channel">Announce to channel</option>
                  <option value="create_ticket">Create ticket (Linear/Jira)</option>
                </select>
              </div>
              {destinations.length > 1 && (
                <button onClick={() => removeDest(i)} style={{ ...btn('danger'), padding: '7px 10px', marginTop: 18 }}>
                  ×
                </button>
              )}
            </div>
            <div>
              <label style={lbl}>Config (JSON)</label>
              <textarea
                rows={3}
                value={dest.configStr}
                onChange={(e) => setDestConfig(i, e.target.value)}
                style={{ ...inp, fontFamily: 'monospace', resize: 'vertical' }}
                placeholder='{"to":"ops@example.com"}'
              />
              {destErrors[i] && <p style={{ fontSize: 11, color: '#DC2626', margin: '4px 0 0' }}>{destErrors[i]}</p>}
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={handleSubmit} style={btn('primary')}>
          Save rule
        </button>
        <button onClick={onCancel} style={btn('secondary')}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function MonitorRulesPage() {
  const { id: monitorId } = useParams<{ id: string }>();
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiReq<{ rules: Rule[] }>(`/api/monitors/${monitorId}/rules`);
      setRules(data.rules);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load rules');
    } finally {
      setLoading(false);
    }
  }, [monitorId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(data: Parameters<typeof RuleForm>[0]['onSave'] extends (d: infer D) => void ? D : never) {
    setSaveError('');
    try {
      await apiReq(`/api/monitors/${monitorId}/rules`, {
        method: 'POST',
        body: JSON.stringify({
          ...data,
          destinations: data.destinations.map((d) => ({ type: d.type, config: d.config })),
        }),
      });
      setCreating(false);
      await load();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save rule');
    }
  }

  async function handleEdit(
    ruleId: string,
    data: Parameters<typeof RuleForm>[0]['onSave'] extends (d: infer D) => void ? D : never,
  ) {
    setSaveError('');
    try {
      await apiReq(`/api/monitors/${monitorId}/rules/${ruleId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...data,
          destinations: data.destinations.map((d) => ({ type: d.type, config: d.config })),
        }),
      });
      setEditingId(null);
      await load();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save rule');
    }
  }

  async function handleDelete(ruleId: string) {
    setDeletingId(ruleId);
    try {
      await apiReq(`/api/monitors/${monitorId}/rules/${ruleId}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete rule');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      style={{
        maxWidth: 860,
        margin: '0 auto',
        padding: '32px 24px',
        fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        color: '#0F0E0C',
      }}
    >
      <div style={{ marginBottom: 24 }}>
        <Link
          href="/settings/endpoint-monitors"
          style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none' }}
        >
          ← Endpoint monitors
        </Link>
        <h1 style={{ margin: '8px 0 4px', fontSize: 22, fontWeight: 700 }}>Routing rules</h1>
        <p style={{ margin: 0, fontSize: 14, color: '#6B6560' }}>
          Rules are evaluated in order when a check fires. All conditions must match for a rule to trigger.
        </p>
      </div>

      {error && (
        <div
          style={{
            background: 'rgba(220,38,38,0.06)',
            border: '1px solid rgba(220,38,38,0.15)',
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
      {saveError && (
        <div
          style={{
            background: 'rgba(220,38,38,0.06)',
            border: '1px solid rgba(220,38,38,0.15)',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            fontSize: 13,
            color: '#DC2626',
          }}
        >
          {saveError}
        </div>
      )}

      {loading && <p style={{ color: '#6B6560', fontSize: 14 }}>Loading…</p>}

      {!loading && (
        <>
          {rules.length === 0 && !creating && (
            <div
              style={{
                background: '#F7F6F3',
                border: '1px solid #E0DDD7',
                borderRadius: 10,
                padding: '40px 24px',
                textAlign: 'center',
                marginBottom: 16,
              }}
            >
              <p style={{ fontSize: 15, color: '#6B6560', margin: '0 0 6px' }}>No routing rules yet</p>
              <p style={{ fontSize: 13, color: '#A09A93', margin: 0 }}>
                Rules tell Sako what to do when a monitor check fails — send an alert, create a ticket, or notify a
                partner.
              </p>
            </div>
          )}

          {rules.map((rule, idx) => (
            <div
              key={rule.id}
              style={{ marginBottom: 12, border: '1px solid #E0DDD7', borderRadius: 10, overflow: 'hidden' }}
            >
              {editingId === rule.id ? (
                <div style={{ padding: 20 }}>
                  <RuleForm
                    initial={rule}
                    onSave={(data) => handleEdit(rule.id, data)}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                <div style={{ padding: '14px 18px' }}>
                  <div
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 11, color: '#A09A93', fontWeight: 500 }}>#{idx + 1}</span>
                      <span style={{ fontWeight: 600, fontSize: 14 }}>{rule.name}</span>
                      {!rule.enabled && (
                        <span
                          style={{
                            fontSize: 11,
                            padding: '2px 7px',
                            borderRadius: 4,
                            background: '#F0EDE8',
                            color: '#A09A93',
                            fontWeight: 600,
                          }}
                        >
                          DISABLED
                        </span>
                      )}
                      {rule.stopOnMatch && (
                        <span
                          style={{
                            fontSize: 11,
                            padding: '2px 7px',
                            borderRadius: 4,
                            background: 'var(--color-brand-light)',
                            color: 'var(--color-brand)',
                            fontWeight: 600,
                          }}
                        >
                          STOP ON MATCH
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => setEditingId(rule.id)} style={btn('secondary')}>
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(rule.id)}
                        disabled={deletingId === rule.id}
                        style={{ ...btn('danger'), opacity: deletingId === rule.id ? 0.6 : 1 }}
                      >
                        {deletingId === rule.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                    <div>
                      <p
                        style={{
                          fontSize: 11,
                          color: '#A09A93',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          margin: '0 0 5px',
                        }}
                      >
                        Conditions
                      </p>
                      {rule.conditions.map((c, ci) => (
                        <div key={ci} style={{ fontSize: 12, color: '#3D3B38', marginBottom: 2 }}>
                          {FIELD_LABELS[c.field] ?? c.field}{' '}
                          <code style={{ background: '#F0EDE8', padding: '1px 5px', borderRadius: 3, fontSize: 11 }}>
                            {OP_LABELS[c.operator] ?? c.operator}
                          </code>{' '}
                          <strong>{c.value}</strong>
                        </div>
                      ))}
                    </div>
                    <div>
                      <p
                        style={{
                          fontSize: 11,
                          color: '#A09A93',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          margin: '0 0 5px',
                        }}
                      >
                        Destinations
                      </p>
                      {rule.destinations.map((d, di) => (
                        <div key={di} style={{ fontSize: 12, color: '#3D3B38', marginBottom: 2 }}>
                          {DEST_LABELS[d.type] ?? d.type}
                        </div>
                      ))}
                    </div>
                    <div>
                      <p
                        style={{
                          fontSize: 11,
                          color: '#A09A93',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          margin: '0 0 5px',
                        }}
                      >
                        Cooldown
                      </p>
                      <span style={{ fontSize: 12, color: '#3D3B38' }}>
                        {rule.cooldownMinutes >= 60
                          ? `${Math.round(rule.cooldownMinutes / 60)}h`
                          : `${rule.cooldownMinutes}m`}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}

          {creating && (
            <div style={{ marginBottom: 16 }}>
              <RuleForm
                onSave={handleCreate}
                onCancel={() => {
                  setCreating(false);
                  setSaveError('');
                }}
              />
            </div>
          )}

          {!creating && (
            <button onClick={() => setCreating(true)} style={btn('primary')}>
              + Add rule
            </button>
          )}
        </>
      )}

      <div style={{ marginTop: 32, paddingTop: 20, borderTop: '1px solid #E0DDD7' }}>
        <Link
          href={`/settings/endpoint-monitors/${monitorId}/partner-mappings`}
          style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none' }}
        >
          Partner field mappings →
        </Link>
      </div>
    </div>
  );
}
