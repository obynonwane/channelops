'use client';

import { useState, useEffect } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';

type PlanConfig = {
  plan: string;
  maxChannels: number;
  maxEmailContacts: number;
  maxSeats: number;
  maxSpaces: number;
  emailMonthlyCap: number;
  features: string[];
  monthlyPriceCents: number;
  updatedAt: string;
};

const PLAN_ORDER = ['trial', 'starter', 'pro', 'growth', 'scale', 'enterprise'];

export default function PlanConfigsPage() {
  const [configs, setConfigs] = useState<PlanConfig[]>([]);
  const [edits, setEdits] = useState<Record<string, Partial<PlanConfig>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [superAdmin, setSuperAdmin] = useState(false);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
    adminFetch<{ configs: PlanConfig[] }>('/admin/plan-configs')
      .then(d => {
        const sorted = [...d.configs].sort(
          (a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan)
        );
        setConfigs(sorted);
      })
      .catch(e => setError(String(e)));
  }, []);

  const edit = (plan: string, field: keyof PlanConfig, value: unknown) => {
    setSuccess('');
    setEdits(prev => ({ ...prev, [plan]: { ...prev[plan], [field]: value } }));
  };

  const save = async (plan: string) => {
    setSaving(plan);
    setSuccess('');
    try {
      const body = edits[plan] ?? {};
      const d = await adminFetch<{ config: PlanConfig }>(`/admin/plan-configs/${plan}`, {
        method: 'PATCH', body: JSON.stringify(body),
      });
      setConfigs(prev => prev.map(c => c.plan === plan ? d.config : c));
      setEdits(prev => { const n = { ...prev }; delete n[plan]; return n; });
      setSuccess(`${plan} plan saved`);
    } catch (e) {
      alert(String(e));
    } finally {
      setSaving(null);
    }
  };

  const val = <K extends keyof PlanConfig>(plan: string, field: K, fallback: PlanConfig[K]): PlanConfig[K] =>
    (edits[plan]?.[field] ?? fallback) as PlanConfig[K];

  if (error) return <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>;
  if (!configs.length) return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#888', fontSize: 13 }}>
        <div style={{ width: 18, height: 18, border: '3px solid #E5E3DF', borderTopColor: '#C84000', borderRadius: '50%', animation: '_spin 0.8s linear infinite', flexShrink: 0 }} />
        Loading plan configs…
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '0.75rem' }}>
        <div>
          <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
          <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Plan configurations</h1>
          <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
            {superAdmin
              ? 'Changes take effect immediately — no deploy needed. Use -1 for unlimited.'
              : 'Read-only view. Super Admin access is required to edit plan configs.'}
          </p>
        </div>
        {success && <span style={{ color: '#059669', fontSize: 13, fontWeight: 600 }}>✓ {success}</span>}
      </div>

      {!superAdmin && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '0.5rem',
          background: '#FFF8F5', border: '1px solid #FECACA',
          borderRadius: 6, padding: '0.6rem 1rem', marginBottom: '1rem', fontSize: 13, color: '#7F1D1D',
        }}>
          <span>🔒</span>
          <span>You are viewing plan configs as System Admin. Sign in as Super Admin to make changes.</span>
        </div>
      )}

      <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', minWidth: 700 }}>
          <thead>
            <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Plan</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Channels</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Email contacts</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Seats</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Spaces</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Email sends / mo</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Price / mo (¢)</th>
              <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555', minWidth: 260 }}>Features</th>
              {superAdmin && <th style={{ padding: '0.65rem 1rem' }}></th>}
            </tr>
          </thead>
          <tbody>
            {configs.map(cfg => {
              const dirty = superAdmin && !!edits[cfg.plan];
              return (
                <tr key={cfg.plan} style={{ borderBottom: '1px solid #E5E3DF', background: dirty ? '#FFF8F5' : undefined }}>
                  <td style={{ padding: '0.65rem 1rem', fontWeight: 700, color: '#0F0E0C', textTransform: 'capitalize' }}>
                    {cfg.plan}
                  </td>
                  {(['maxChannels', 'maxEmailContacts', 'maxSeats', 'maxSpaces', 'emailMonthlyCap', 'monthlyPriceCents'] as const).map(f => (
                    <td key={f} style={{ padding: '0.65rem 1rem' }}>
                      {superAdmin ? (
                        <input
                          type="number"
                          value={val(cfg.plan, f, cfg[f]) as number}
                          onChange={e => edit(cfg.plan, f, Number(e.target.value))}
                          style={{ width: 76, padding: '0.3rem 0.45rem', border: '1px solid #D1CEC9', borderRadius: 5, fontSize: 12 }}
                        />
                      ) : (
                        <span style={{ color: '#333' }}>{cfg[f]}</span>
                      )}
                    </td>
                  ))}
                  <td style={{ padding: '0.65rem 1rem' }}>
                    {superAdmin ? (
                      <input
                        type="text"
                        value={(edits[cfg.plan]?.features ?? cfg.features).join(', ')}
                        onChange={e => edit(cfg.plan, 'features', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                        style={{ width: '100%', padding: '0.3rem 0.45rem', border: '1px solid #D1CEC9', borderRadius: 5, fontSize: 11 }}
                      />
                    ) : (
                      <span style={{ color: '#555', fontSize: 12 }}>{cfg.features.join(', ')}</span>
                    )}
                  </td>
                  {superAdmin && (
                    <td style={{ padding: '0.65rem 1rem' }}>
                      {dirty && (
                        <button
                          onClick={() => void save(cfg.plan)}
                          disabled={saving === cfg.plan}
                          style={{
                            padding: '0.35rem 0.85rem',
                            background: '#C84000', color: '#fff',
                            border: 'none', borderRadius: 5,
                            fontWeight: 700, cursor: saving === cfg.plan ? 'not-allowed' : 'pointer',
                            fontSize: 12, whiteSpace: 'nowrap',
                          }}
                        >
                          {saving === cfg.plan ? '…' : 'Save'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
