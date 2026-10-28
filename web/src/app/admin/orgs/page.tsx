'use client';

import { useState, useEffect, useCallback } from 'react';

type Org = {
  id: string;
  slug: string;
  name: string;
  plan: string;
  trialEndsAt: string | null;
  emergencyStopActive: boolean;
  stripeCustomerId: string | null;
  createdAt: string;
};

type OrgDetail = Org & {
  members: { id: string; email: string; name: string; orgRole: string | null; createdAt: string }[];
  [key: string]: unknown;
};

const ADMIN_API = process.env['NEXT_PUBLIC_API_URL'] ?? '';
const ADMIN_KEY = process.env['NEXT_PUBLIC_ADMIN_API_KEY'] ?? '';

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ADMIN_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${ADMIN_KEY}`, 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

const PLAN_COLORS: Record<string, string> = {
  trial: '#999', starter: '#3b82f6', pro: '#8b5cf6',
  growth: '#10b981', scale: '#f59e0b', enterprise: '#C84000',
};

export default function AdminOrgsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selected, setSelected] = useState<OrgDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [patchPlan, setPatchPlan] = useState('');
  const [patchOverrides, setPatchOverrides] = useState({ channels: '', seats: '', spaces: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminFetch<{ orgs: Org[] }>('/admin/orgs')
      .then(d => setOrgs(d.orgs))
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  const loadOrg = useCallback(async (id: string) => {
    const d = await adminFetch<{ org: OrgDetail; members: OrgDetail['members'] }>(`/admin/orgs/${id}`);
    setSelected({ ...d.org, members: d.members });
    setPatchPlan(d.org.plan);
    setPatchOverrides({ channels: '', seats: '', spaces: '' });
  }, []);

  const saveOrg = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = { plan: patchPlan };
      if (patchOverrides.channels !== '') body['planOverrideChannels'] = Number(patchOverrides.channels) || null;
      if (patchOverrides.seats !== '')    body['planOverrideSeats']    = Number(patchOverrides.seats)    || null;
      if (patchOverrides.spaces !== '')   body['planOverrideSpaces']   = Number(patchOverrides.spaces)   || null;
      await adminFetch(`/admin/orgs/${selected.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      const updated = orgs.map(o => o.id === selected.id ? { ...o, plan: patchPlan } : o);
      setOrgs(updated);
      setSelected(prev => prev ? { ...prev, plan: patchPlan } : null);
    } catch (e) {
      alert(String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p>Loading…</p>;
  if (error)   return <p style={{ color: '#C84000' }}>{error}</p>;

  return (
    <div style={{ display: 'flex', gap: '2rem' }}>
      <div style={{ flex: 1 }}>
        <h2 style={{ margin: '0 0 1rem', fontSize: 18, fontWeight: 700 }}>Organisations ({orgs.length})</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #E5E3DF', textAlign: 'left' }}>
              <th style={{ padding: '0.5rem 0.75rem' }}>Name</th>
              <th style={{ padding: '0.5rem 0.75rem' }}>Plan</th>
              <th style={{ padding: '0.5rem 0.75rem' }}>Created</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map(org => (
              <tr
                key={org.id}
                onClick={() => void loadOrg(org.id)}
                style={{ borderBottom: '1px solid #E5E3DF', cursor: 'pointer', background: selected?.id === org.id ? '#FFF8F5' : undefined }}
              >
                <td style={{ padding: '0.5rem 0.75rem', fontWeight: 500 }}>
                  {org.name}
                  {org.emergencyStopActive && <span style={{ marginLeft: 6, color: '#C84000', fontSize: 11 }}>⏹ STOP</span>}
                </td>
                <td style={{ padding: '0.5rem 0.75rem' }}>
                  <span style={{ background: PLAN_COLORS[org.plan] ?? '#999', color: '#fff', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600 }}>
                    {org.plan}
                  </span>
                </td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#666' }}>
                  {new Date(org.createdAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div style={{ width: 360, background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.5rem', alignSelf: 'flex-start' }}>
          <h3 style={{ margin: '0 0 0.5rem', fontSize: 16, fontWeight: 700 }}>{selected.name}</h3>
          <p style={{ margin: '0 0 1rem', color: '#666', fontSize: 13 }}>/{selected.slug}</p>
          {selected.stripeCustomerId && (
            <p style={{ margin: '0 0 1rem', fontSize: 12, color: '#888' }}>Stripe: {selected.stripeCustomerId}</p>
          )}

          <label style={{ fontSize: 13, fontWeight: 500 }}>Plan</label>
          <select value={patchPlan} onChange={e => setPatchPlan(e.target.value)} style={{ display: 'block', width: '100%', padding: '0.4rem', marginTop: 4, marginBottom: '0.75rem', border: '1px solid #ccc', borderRadius: 6, fontSize: 13 }}>
            {['trial','starter','pro','growth','scale','enterprise'].map(p => <option key={p} value={p}>{p}</option>)}
          </select>

          <label style={{ fontSize: 13, fontWeight: 500 }}>Channel override (blank = plan default)</label>
          <input type="number" value={patchOverrides.channels} onChange={e => setPatchOverrides(p => ({ ...p, channels: e.target.value }))} placeholder="e.g. 500" style={{ display: 'block', width: '100%', padding: '0.4rem', marginTop: 4, marginBottom: '0.5rem', border: '1px solid #ccc', borderRadius: 6, fontSize: 13, boxSizing: 'border-box' }} />
          <label style={{ fontSize: 13, fontWeight: 500 }}>Seat override</label>
          <input type="number" value={patchOverrides.seats} onChange={e => setPatchOverrides(p => ({ ...p, seats: e.target.value }))} placeholder="e.g. 50" style={{ display: 'block', width: '100%', padding: '0.4rem', marginTop: 4, marginBottom: '0.5rem', border: '1px solid #ccc', borderRadius: 6, fontSize: 13, boxSizing: 'border-box' }} />
          <label style={{ fontSize: 13, fontWeight: 500 }}>Space override</label>
          <input type="number" value={patchOverrides.spaces} onChange={e => setPatchOverrides(p => ({ ...p, spaces: e.target.value }))} placeholder="e.g. 20" style={{ display: 'block', width: '100%', padding: '0.4rem', marginTop: 4, marginBottom: '1rem', border: '1px solid #ccc', borderRadius: 6, fontSize: 13, boxSizing: 'border-box' }} />

          <button onClick={void saveOrg} disabled={saving} style={{ width: '100%', padding: '0.5rem', background: '#C84000', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>

          <h4 style={{ margin: '1.25rem 0 0.5rem', fontSize: 13, fontWeight: 600 }}>Members ({selected.members.length})</h4>
          {selected.members.map(m => (
            <div key={m.id} style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
              {m.email} {m.orgRole ? <span style={{ color: '#C84000' }}>({m.orgRole})</span> : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
