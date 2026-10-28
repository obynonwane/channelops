'use client';

import { useState, useEffect } from 'react';

type PlanConfig = {
  plan: string;
  maxChannels: number;
  maxSeats: number;
  maxSpaces: number;
  features: string[];
  monthlyPriceCents: number;
  updatedAt: string;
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

export default function AdminPlanConfigsPage() {
  const [configs, setConfigs] = useState<PlanConfig[]>([]);
  const [edits, setEdits] = useState<Record<string, Partial<PlanConfig>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    adminFetch<{ configs: PlanConfig[] }>('/admin/plan-configs')
      .then(d => setConfigs(d.configs))
      .catch(e => setError(String(e)));
  }, []);

  const edit = (plan: string, field: keyof PlanConfig, value: unknown) => {
    setEdits(prev => ({ ...prev, [plan]: { ...prev[plan], [field]: value } }));
  };

  const save = async (plan: string) => {
    setSaving(plan);
    try {
      const body = edits[plan] ?? {};
      const d = await adminFetch<{ config: PlanConfig }>(`/admin/plan-configs/${plan}`, {
        method: 'PATCH', body: JSON.stringify(body),
      });
      setConfigs(prev => prev.map(c => c.plan === plan ? d.config : c));
      setEdits(prev => { const n = { ...prev }; delete n[plan]; return n; });
    } catch (e) {
      alert(String(e));
    } finally {
      setSaving(null);
    }
  };

  const val = (plan: string, field: keyof PlanConfig, fallback: unknown) =>
    (edits[plan]?.[field] ?? fallback) as string | number;

  if (error) return <p style={{ color: '#C84000' }}>{error}</p>;
  if (!configs.length) return <p>Loading…</p>;

  return (
    <div>
      <h2 style={{ margin: '0 0 1.25rem', fontSize: 18, fontWeight: 700 }}>Plan configurations</h2>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#666' }}>
        Changes take effect immediately — no deploy needed. -1 = unlimited.
      </p>
      <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #E5E3DF', textAlign: 'left' }}>
            <th style={{ padding: '0.5rem 0.75rem' }}>Plan</th>
            <th style={{ padding: '0.5rem 0.75rem' }}>Channels</th>
            <th style={{ padding: '0.5rem 0.75rem' }}>Seats</th>
            <th style={{ padding: '0.5rem 0.75rem' }}>Spaces</th>
            <th style={{ padding: '0.5rem 0.75rem' }}>Price/mo (¢)</th>
            <th style={{ padding: '0.5rem 0.75rem' }}>Features</th>
            <th style={{ padding: '0.5rem 0.75rem' }}></th>
          </tr>
        </thead>
        <tbody>
          {configs.map(cfg => {
            const dirty = !!edits[cfg.plan];
            return (
              <tr key={cfg.plan} style={{ borderBottom: '1px solid #E5E3DF', background: dirty ? '#FFF8F5' : undefined }}>
                <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>{cfg.plan}</td>
                {(['maxChannels', 'maxSeats', 'maxSpaces', 'monthlyPriceCents'] as const).map(f => (
                  <td key={f} style={{ padding: '0.5rem 0.75rem' }}>
                    <input
                      type="number"
                      value={val(cfg.plan, f, cfg[f]) as number}
                      onChange={e => edit(cfg.plan, f, Number(e.target.value))}
                      style={{ width: 72, padding: '0.25rem 0.4rem', border: '1px solid #ccc', borderRadius: 4, fontSize: 12 }}
                    />
                  </td>
                ))}
                <td style={{ padding: '0.5rem 0.75rem' }}>
                  <input
                    type="text"
                    value={(edits[cfg.plan]?.features ?? cfg.features).join(', ')}
                    onChange={e => edit(cfg.plan, 'features', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                    style={{ width: 260, padding: '0.25rem 0.4rem', border: '1px solid #ccc', borderRadius: 4, fontSize: 11 }}
                  />
                </td>
                <td style={{ padding: '0.5rem 0.75rem' }}>
                  {dirty && (
                    <button
                      onClick={() => void save(cfg.plan)}
                      disabled={saving === cfg.plan}
                      style={{ padding: '0.3rem 0.75rem', background: '#C84000', color: '#fff', border: 'none', borderRadius: 5, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}
                    >
                      {saving === cfg.plan ? '…' : 'Save'}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
