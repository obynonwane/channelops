'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import PartnerSearch, { type PartnerChoice } from '@/components/PartnerSearch';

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

type Mapping = {
  id: string;
  arrayPath: string;
  idField: string;
  fieldValue: string;
  partnerId: string;
};

type Partner = { id: string; name: string };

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
    ? { background: '#C84000', color: '#fff' }
    : variant === 'danger'
      ? { background: '#fff', color: '#DC2626', border: '1px solid #FECACA' }
      : { background: '#fff', color: '#0F0E0C', border: '1px solid #E0DDD7' }),
});

const PAGE = 20;

const EMPTY = { arrayPath: '', idField: '', fieldValue: '', partnerId: '' };

export default function MonitorPartnerMappingsPage() {
  const { id: monitorId } = useParams<{ id: string }>();
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [spaceId, setSpaceId] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<PartnerChoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ ...EMPTY });
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadMappings = useCallback(async () => {
    try {
      const data = await apiReq<{ mappings: Mapping[] }>(`/api/monitors/${monitorId}/partner-mappings`);
      setMappings(data.mappings);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load mappings');
    }
  }, [monitorId]);

  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const [mappingData, monitorData] = await Promise.all([
          apiReq<{ mappings: Mapping[] }>(`/api/monitors/${monitorId}/partner-mappings`),
          apiReq<{ monitor: { spaceId: string } }>(`/api/endpoint-monitors/${monitorId}`),
        ]);
        setMappings(mappingData.mappings);
        setSpaceId(monitorData.monitor.spaceId);
        const unique = [...new Set(mappingData.mappings.map((m) => m.partnerId))];
        const known = await Promise.all(
          unique.map((pid) =>
            apiReq<{ partner: Partner }>(`/api/partners/${pid}`)
              .then((r) => [pid, r.partner.name] as const)
              .catch(() => null),
          ),
        );
        setNames(Object.fromEntries(known.filter((k) => k !== null)));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        setLoading(false);
      }
    }
    void init();
  }, [monitorId]);

  async function handleCreate() {
    if (!form.arrayPath || !form.idField || !form.fieldValue || !form.partnerId) {
      setSaveError('All fields are required.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await apiReq(`/api/monitors/${monitorId}/partner-mappings`, {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (chosen) setNames((n) => ({ ...n, [chosen.id]: chosen.name }));
      setCreating(false);
      setForm({ ...EMPTY });
      setChosen(null);
      await loadMappings();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(mId: string) {
    setDeletingId(mId);
    try {
      await apiReq(`/api/monitors/${monitorId}/partner-mappings/${mId}`, { method: 'DELETE' });
      await loadMappings();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
    } finally {
      setDeletingId(null);
    }
  }

  const partnerName = (id: string) => names[id] ?? 'A partner you cannot see';
  const searchPartners = useCallback(
    async (typed: string) => {
      const qs = new URLSearchParams({ spaceId, limit: String(PAGE) });
      if (typed) qs.set('q', typed);
      const page = await apiReq<{ partners: Partner[] }>(`/api/partners?${qs.toString()}`);
      return page.partners;
    },
    [spaceId],
  );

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
        <Link href="/settings/endpoint-monitors" style={{ fontSize: 13, color: '#C84000', textDecoration: 'none' }}>
          ← Endpoint monitors
        </Link>
        <h1 style={{ margin: '8px 0 4px', fontSize: 22, fontWeight: 700 }}>Partner field mappings</h1>
        <p style={{ margin: 0, fontSize: 14, color: '#6B6560', lineHeight: 1.6 }}>
          Map values in the monitor's JSON response to partners so routing rules can notify the right partner when a
          specific service or resource they own has a problem.
        </p>
      </div>

      <div
        style={{
          background: '#FEF0E7',
          border: '1px solid rgba(200,64,0,0.2)',
          borderRadius: 8,
          padding: '12px 16px',
          marginBottom: 20,
          fontSize: 13,
          color: '#7A2600',
          lineHeight: 1.55,
        }}
      >
        <strong>How it works:</strong> If your API returns an array like{' '}
        <code style={{ fontSize: 12, background: 'rgba(200,64,0,0.1)', padding: '1px 5px', borderRadius: 3 }}>
          {`[{"service":"payments","status":"down"}]`}
        </code>
        , set Array path to{' '}
        <code style={{ fontSize: 12, background: 'rgba(200,64,0,0.1)', padding: '1px 5px', borderRadius: 3 }}>
          services
        </code>
        , Field name to{' '}
        <code style={{ fontSize: 12, background: 'rgba(200,64,0,0.1)', padding: '1px 5px', borderRadius: 3 }}>
          service
        </code>
        , and Field value to{' '}
        <code style={{ fontSize: 12, background: 'rgba(200,64,0,0.1)', padding: '1px 5px', borderRadius: 3 }}>
          payments
        </code>{' '}
        to map that entry to a specific partner.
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

      {loading && <p style={{ color: '#6B6560', fontSize: 14 }}>Loading…</p>}

      {!loading && (
        <>
          {mappings.length === 0 && !creating && (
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
              <p style={{ fontSize: 15, color: '#6B6560', margin: '0 0 6px' }}>No partner mappings yet</p>
              <p style={{ fontSize: 13, color: '#A09A93', margin: 0 }}>
                Add a mapping to route alerts to specific partners based on JSON field values.
              </p>
            </div>
          )}

          {mappings.length > 0 && (
            <div style={{ marginBottom: 16, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 580 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #E0DDD7', textAlign: 'left' }}>
                    <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Array path</th>
                    <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Field name</th>
                    <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Field value</th>
                    <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Partner</th>
                    <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {mappings.map((m) => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #F0EDE8' }}>
                      <td style={{ padding: '10px 12px' }}>
                        <code style={{ fontSize: 12, background: '#F0EDE8', padding: '2px 6px', borderRadius: 3 }}>
                          {m.arrayPath}
                        </code>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <code style={{ fontSize: 12, background: '#F0EDE8', padding: '2px 6px', borderRadius: 3 }}>
                          {m.idField}
                        </code>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <code style={{ fontSize: 12, background: '#F0EDE8', padding: '2px 6px', borderRadius: 3 }}>
                          {m.fieldValue}
                        </code>
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: 500 }}>{partnerName(m.partnerId)}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <button
                          onClick={() => handleDelete(m.id)}
                          disabled={deletingId === m.id}
                          style={{
                            ...btn('danger'),
                            padding: '4px 10px',
                            fontSize: 12,
                            opacity: deletingId === m.id ? 0.6 : 1,
                          }}
                        >
                          {deletingId === m.id ? 'Removing…' : 'Remove'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {creating ? (
            <div
              style={{
                background: '#F7F6F3',
                border: '1px solid #E0DDD7',
                borderRadius: 10,
                padding: '20px 22px',
                marginBottom: 16,
              }}
            >
              <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700 }}>New mapping</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={lbl}>Array path</label>
                  <input
                    value={form.arrayPath}
                    onChange={(e) => setForm((f) => ({ ...f, arrayPath: e.target.value }))}
                    style={inp}
                    placeholder="e.g. services"
                  />
                </div>
                <div>
                  <label style={lbl}>Field name</label>
                  <input
                    value={form.idField}
                    onChange={(e) => setForm((f) => ({ ...f, idField: e.target.value }))}
                    style={inp}
                    placeholder="e.g. service"
                  />
                </div>
                <div>
                  <label style={lbl}>Field value</label>
                  <input
                    value={form.fieldValue}
                    onChange={(e) => setForm((f) => ({ ...f, fieldValue: e.target.value }))}
                    style={inp}
                    placeholder="e.g. payments"
                  />
                </div>
                <div>
                  <label style={lbl}>Partner</label>
                  <PartnerSearch
                    label="Partner"
                    chosen={chosen}
                    search={searchPartners}
                    onChoose={(p) => {
                      setChosen(p);
                      setForm((f) => ({ ...f, partnerId: p?.id ?? '' }));
                    }}
                  />
                </div>
              </div>
              {saveError && <p style={{ fontSize: 12, color: '#DC2626', margin: '0 0 12px' }}>{saveError}</p>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleCreate}
                  disabled={saving}
                  style={{ ...btn('primary'), opacity: saving ? 0.7 : 1 }}
                >
                  {saving ? 'Saving…' : 'Save mapping'}
                </button>
                <button
                  onClick={() => {
                    setCreating(false);
                    setSaveError('');
                    setForm({ ...EMPTY });
                    setChosen(null);
                  }}
                  style={btn('secondary')}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setCreating(true)} style={btn('primary')}>
              + Add mapping
            </button>
          )}
        </>
      )}

      <div style={{ marginTop: 32, paddingTop: 20, borderTop: '1px solid #E0DDD7' }}>
        <Link
          href={`/settings/endpoint-monitors/${monitorId}/rules`}
          style={{ fontSize: 13, color: '#C84000', textDecoration: 'none' }}
        >
          ← Routing rules
        </Link>
      </div>
    </div>
  );
}
