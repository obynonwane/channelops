'use client';

import { useState, useEffect } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';

type PlanConfig = {
  plan: string;
  maxChannels: number;
  maxSeats: number;
  maxSpaces: number;
  emailMonthlyCap: number;
  features: string[];
  monthlyPriceCents: number;
  updatedAt: string;
};

const PLAN_ORDER = ['trial', 'seat', 'starter', 'pro', 'growth', 'scale', 'enterprise'];

const PLAN_META: Record<string, { label: string; bg: string; text: string; border: string }> = {
  trial: { label: 'Trial', bg: '#f3f4f6', text: '#374151', border: '#d1d5db' },
  seat: { label: 'Seat', bg: '#ecfeff', text: '#0e7490', border: '#a5f3fc' },
  starter: { label: 'Starter', bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  pro: { label: 'Pro', bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  growth: { label: 'Growth', bg: '#f0fdfa', text: '#0f766e', border: '#99f6e4' },
  scale: { label: 'Scale', bg: '#fff7ed', text: '#c2410c', border: '#fed7aa' },
  enterprise: { label: 'Enterprise', bg: '#fefce8', text: '#a16207', border: '#fde68a' },
};

const FIELD_LABELS: Record<string, string> = {
  maxChannels: 'Channels',
  maxSeats: 'Seats',
  maxSpaces: 'Spaces',
  emailMonthlyCap: 'Email sends / mo',
};

const INT_MAX = 2147483647;
const isUnlimited = (n: number) => n === -1 || n === INT_MAX;

function fmtNum(n: number): string {
  if (isUnlimited(n)) return '∞';
  return n.toLocaleString();
}

function fmtPrice(cents: number): string {
  if (cents === 0) return 'Free';
  const d = Math.floor(cents / 100);
  const c = cents % 100;
  return c === 0 ? `$${d.toLocaleString()}/mo` : `$${(cents / 100).toFixed(2)}/mo`;
}

const FEATURE_LABELS: Record<string, string> = {
  basic_send: 'Basic send',
  test_send: 'Test send',
  api_access: 'API access',
  approval_workflow: 'Approvals',
  multiple_spaces: 'Multi-space',
  white_label: 'White label',
  crm_sync: 'CRM sync',
  sso: 'SSO',
  scim: 'SCIM',
  agent_triggers: 'Agent triggers',
  custom_domain: 'Custom domain',
  branded_reach: 'Branded Reach',
};

function FeatureChip({ name }: { name: string }) {
  const label = FEATURE_LABELS[name] ?? name.replace(/_/g, ' ');
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        background: '#f1f0ee',
        border: '1px solid #e5e3df',
        borderRadius: 100,
        fontSize: 11,
        fontWeight: 500,
        color: '#374151',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

function StatCell({
  label,
  value,
  editing,
  onChange,
}: {
  label: string;
  value: number;
  editing: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div style={{ minWidth: 110 }}>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 600,
          color: '#9ca3af',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      {editing ? (
        <input
          type="number"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            width: '100%',
            padding: '5px 8px',
            border: '1.5px solid #C84000',
            borderRadius: 6,
            fontSize: 13,
            fontWeight: 600,
            background: '#fff8f5',
            color: '#0f0e0c',
            outline: 'none',
          }}
        />
      ) : (
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: isUnlimited(value) ? '#9ca3af' : '#0f0e0c',
          }}
        >
          {fmtNum(value)}
        </div>
      )}
    </div>
  );
}

export default function PlanConfigsPage() {
  const [configs, setConfigs] = useState<PlanConfig[]>([]);
  const [edits, setEdits] = useState<Record<string, Partial<PlanConfig>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [editingRows, setEditingRows] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
    adminFetch<{ configs: PlanConfig[] }>('/admin/plan-configs')
      .then((d) => {
        const sorted = [...d.configs].sort((a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan));
        setConfigs(sorted);
      })
      .catch((e) => setError(String(e)));
  }, []);

  const startEdit = (plan: string) => setEditingRows((s) => new Set([...s, plan]));

  const cancelEdit = (plan: string) => {
    setEditingRows((s) => {
      const n = new Set(s);
      n.delete(plan);
      return n;
    });
    setEdits((prev) => {
      const n = { ...prev };
      delete n[plan];
      return n;
    });
  };

  const edit = (plan: string, field: keyof PlanConfig, value: unknown) => {
    setSaved(null);
    setEdits((prev) => ({ ...prev, [plan]: { ...prev[plan], [field]: value } }));
  };

  const save = async (plan: string) => {
    setSaving(plan);
    setSaved(null);
    try {
      const body = edits[plan] ?? {};
      const d = await adminFetch<{ config: PlanConfig }>(`/admin/plan-configs/${plan}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setConfigs((prev) => prev.map((c) => (c.plan === plan ? d.config : c)));
      setEdits((prev) => {
        const n = { ...prev };
        delete n[plan];
        return n;
      });
      setEditingRows((s) => {
        const n = new Set(s);
        n.delete(plan);
        return n;
      });
      setSaved(plan);
      setTimeout(() => setSaved((p) => (p === plan ? null : p)), 3000);
    } catch (e) {
      alert(String(e));
    } finally {
      setSaving(null);
    }
  };

  const val = <K extends keyof PlanConfig>(plan: string, field: K, fallback: PlanConfig[K]): PlanConfig[K] =>
    (edits[plan]?.[field] ?? fallback) as PlanConfig[K];

  if (error) return <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>;
  if (!configs.length)
    return (
      <div>
        <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#888', fontSize: 13 }}>
          <div
            style={{
              width: 18,
              height: 18,
              border: '3px solid #E5E3DF',
              borderTopColor: '#C84000',
              borderRadius: '50%',
              animation: '_spin 0.8s linear infinite',
              flexShrink: 0,
            }}
          />
          Loading plan configs…
        </div>
      </div>
    );

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 800, color: '#0F0E0C', letterSpacing: '-0.02em' }}>
          Plan configurations
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: '#6B7280' }}>
          {superAdmin
            ? 'Changes take effect immediately — no deploy needed. Use -1 for unlimited.'
            : 'Read-only view. Super Admin access required to edit.'}
        </p>
      </div>

      {!superAdmin && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            background: '#fff8f5',
            border: '1px solid #fed7aa',
            borderRadius: 8,
            padding: '0.7rem 1rem',
            marginBottom: '1.5rem',
            fontSize: 13,
            color: '#9a3412',
          }}
        >
          <span>🔒</span>
          <span>You are viewing plan configs as System Admin. Sign in as Super Admin to make changes.</span>
        </div>
      )}

      {/* Plan cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {configs.map((cfg) => {
          const meta = PLAN_META[cfg.plan] ?? PLAN_META['trial']!;
          const isEditing = editingRows.has(cfg.plan);
          const isSaving = saving === cfg.plan;
          const wasSaved = saved === cfg.plan;
          const numFields = ['maxChannels', 'maxSeats', 'maxSpaces', 'emailMonthlyCap'] as const;

          const featuresValue = (edits[cfg.plan]?.features ?? cfg.features) as string[];
          const priceValue = val(cfg.plan, 'monthlyPriceCents', cfg.monthlyPriceCents) as number;

          return (
            <div
              key={cfg.plan}
              style={{
                background: '#fff',
                border: `1px solid ${isEditing ? '#C84000' : '#e5e3df'}`,
                borderRadius: 12,
                overflow: 'hidden',
                transition: 'border-color 0.15s',
              }}
            >
              {/* Card header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 20px',
                  borderBottom: '1px solid #f1f0ee',
                  background: isEditing ? '#fff8f5' : '#fafaf9',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '3px 12px',
                      background: meta.bg,
                      color: meta.text,
                      border: `1px solid ${meta.border}`,
                      borderRadius: 100,
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: '0.01em',
                    }}
                  >
                    {meta.label}
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 700, color: '#0f0e0c' }}>
                    {isEditing ? (
                      <span style={{ fontSize: 13, color: '#6b7280' }}>editing…</span>
                    ) : (
                      fmtPrice(cfg.monthlyPriceCents)
                    )}
                  </span>
                  {wasSaved && <span style={{ fontSize: 12, color: '#059669', fontWeight: 600 }}>✓ Saved</span>}
                </div>
                {superAdmin && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    {isEditing ? (
                      <>
                        <button
                          onClick={() => cancelEdit(cfg.plan)}
                          disabled={isSaving}
                          style={{
                            padding: '6px 14px',
                            background: 'none',
                            border: '1px solid #d1d5db',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            color: '#6b7280',
                            cursor: 'pointer',
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => void save(cfg.plan)}
                          disabled={isSaving}
                          style={{
                            padding: '6px 16px',
                            background: isSaving ? '#e5e3df' : '#C84000',
                            color: isSaving ? '#9ca3af' : '#fff',
                            border: 'none',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: isSaving ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          {isSaving ? (
                            <>
                              <div
                                style={{
                                  width: 12,
                                  height: 12,
                                  border: '2px solid #9ca3af',
                                  borderTopColor: '#374151',
                                  borderRadius: '50%',
                                  animation: '_spin 0.8s linear infinite',
                                }}
                              />{' '}
                              Saving…
                            </>
                          ) : (
                            'Save changes'
                          )}
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => startEdit(cfg.plan)}
                        style={{
                          padding: '6px 14px',
                          background: 'none',
                          border: '1px solid #d1d5db',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#374151',
                          cursor: 'pointer',
                        }}
                      >
                        Edit
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Limits grid */}
              <div style={{ padding: '16px 20px' }}>
                <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 16 }}>
                  {numFields.map((f) => (
                    <StatCell
                      key={f}
                      label={FIELD_LABELS[f]!}
                      value={val(cfg.plan, f, cfg[f]) as number}
                      editing={isEditing}
                      onChange={(v) => edit(cfg.plan, f, v)}
                    />
                  ))}

                  {/* Price field */}
                  <div style={{ minWidth: 110 }}>
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        color: '#9ca3af',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        marginBottom: 4,
                      }}
                    >
                      Price / month
                    </div>
                    {isEditing ? (
                      <div>
                        <input
                          type="number"
                          value={priceValue}
                          onChange={(e) => edit(cfg.plan, 'monthlyPriceCents', Number(e.target.value))}
                          style={{
                            width: '100%',
                            padding: '5px 8px',
                            border: '1.5px solid #C84000',
                            borderRadius: 6,
                            fontSize: 13,
                            fontWeight: 600,
                            background: '#fff8f5',
                            color: '#0f0e0c',
                            outline: 'none',
                          }}
                        />
                        <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 2 }}>in cents (100 = $1)</div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 16, fontWeight: 700, color: '#0f0e0c' }}>
                        {fmtPrice(cfg.monthlyPriceCents)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Features */}
                <div>
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: '#9ca3af',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      marginBottom: 6,
                    }}
                  >
                    Features
                  </div>
                  {isEditing ? (
                    <input
                      type="text"
                      value={featuresValue.join(', ')}
                      onChange={(e) =>
                        edit(
                          cfg.plan,
                          'features',
                          e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        )
                      }
                      style={{
                        width: '100%',
                        padding: '6px 10px',
                        border: '1.5px solid #C84000',
                        borderRadius: 6,
                        fontSize: 12,
                        background: '#fff8f5',
                        color: '#0f0e0c',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      placeholder="feature_key, another_key, ..."
                    />
                  ) : (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {cfg.features.map((f) => (
                        <FeatureChip key={f} name={f} />
                      ))}
                      {cfg.features.length === 0 && <span style={{ fontSize: 12, color: '#9ca3af' }}>No features</span>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
