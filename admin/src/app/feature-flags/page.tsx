'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { flagLabel } from '@/lib/constants';

type FlagMatrix = Record<string, Record<string, boolean>>;

type FlagsResponse = {
  flags: FlagMatrix;
  tiers: string[];
  flagNames: string[];
};

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!checked)}
      title={disabled ? 'Read-only' : checked ? 'Click to disable' : 'Click to enable'}
      style={{
        width: 36,
        height: 20,
        borderRadius: 10,
        border: 'none',
        background: checked ? '#10b981' : '#D1CEC9',
        cursor: disabled ? 'default' : 'pointer',
        position: 'relative',
        transition: 'background 0.15s',
        opacity: disabled ? 0.6 : 1,
        padding: 0,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          display: 'block',
          width: 14,
          height: 14,
          borderRadius: '50%',
          background: '#fff',
          position: 'absolute',
          top: 3,
          left: checked ? 19 : 3,
          transition: 'left 0.15s',
          boxShadow: '0 1px 2px rgba(0,0,0,0.25)',
        }}
      />
    </button>
  );
}

export default function FeatureFlagsPage() {
  const [data, setData] = useState<FlagsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [cellMsg, setCellMsg] = useState<Record<string, string>>({});
  const [superAdmin, setSuperAdmin] = useState(false);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await adminFetch<FlagsResponse>('/admin/feature-flags');
      setData(d);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggle = async (flag: string, tier: string, newValue: boolean) => {
    if (!superAdmin || !data) return;
    const cellKey = `${flag}:${tier}`;
    setSavingCell(cellKey);
    setCellMsg((prev) => ({ ...prev, [cellKey]: '' }));
    try {
      await adminFetch<unknown>('/admin/feature-flags', {
        method: 'PUT',
        body: JSON.stringify({ flag, tier, enabled: newValue }),
      });
      setData((prev) => {
        if (!prev) return prev;
        const newFlags: FlagMatrix = { ...prev.flags };
        newFlags[flag] = { ...newFlags[flag], [tier]: newValue };
        return { ...prev, flags: newFlags };
      });
      setCellMsg((prev) => ({ ...prev, [cellKey]: '✓' }));
      setTimeout(() => setCellMsg((prev) => ({ ...prev, [cellKey]: '' })), 2000);
    } catch (e) {
      setCellMsg((prev) => ({ ...prev, [cellKey]: '✗ ' + String(e).slice(0, 40) }));
    } finally {
      setSavingCell(null);
    }
  };

  if (loading)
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
          Loading feature flags…
        </div>
      </div>
    );
  if (error) return <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>;
  if (!data) return null;

  const { flags, tiers, flagNames } = data;

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
        <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Feature flags</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
          Controls which features are available on each plan tier. Changes take effect immediately.
        </p>
      </div>

      {!superAdmin && (
        <div
          style={{
            background: '#FFF8F5',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            fontSize: 13,
            color: '#92400E',
          }}
        >
          <strong>Read-only view.</strong> Super Admin access required to toggle flags.
        </div>
      )}

      <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF' }}>
              <th
                style={{
                  padding: '0.75rem 1rem',
                  fontWeight: 600,
                  color: '#555',
                  textAlign: 'left',
                  whiteSpace: 'nowrap',
                  minWidth: 220,
                }}
              >
                Feature
              </th>
              {tiers.map((tier) => (
                <th
                  key={tier}
                  style={{
                    padding: '0.75rem 1rem',
                    fontWeight: 600,
                    color: '#555',
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                    textTransform: 'capitalize',
                  }}
                >
                  {tier}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flagNames.map((flag, i) => (
              <tr key={flag} style={{ borderBottom: i < flagNames.length - 1 ? '1px solid #E5E3DF' : 'none' }}>
                <td style={{ padding: '0.75rem 1rem', fontWeight: 500, color: '#0F0E0C' }}>
                  {flagLabel(flag)}
                  <div style={{ fontSize: 11, color: '#aaa', fontFamily: 'monospace', marginTop: 1 }}>{flag}</div>
                </td>
                {tiers.map((tier) => {
                  const cellKey = `${flag}:${tier}`;
                  const enabled = flags[flag]?.[tier] ?? false;
                  const isSaving = savingCell === cellKey;
                  const msg = cellMsg[cellKey] ?? '';
                  return (
                    <td key={tier} style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        {isSaving ? (
                          <span style={{ fontSize: 11, color: '#aaa' }}>…</span>
                        ) : (
                          <Toggle
                            checked={enabled}
                            onChange={(v) => void handleToggle(flag, tier, v)}
                            disabled={!superAdmin}
                          />
                        )}
                        {msg && (
                          <span style={{ fontSize: 10, color: msg.startsWith('✓') ? '#059669' : '#DC2626' }}>
                            {msg}
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {flagNames.length === 0 && (
              <tr>
                <td
                  colSpan={tiers.length + 1}
                  style={{ padding: '2rem', textAlign: 'center', color: '#aaa', fontSize: 13 }}
                >
                  No feature flags configured yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
