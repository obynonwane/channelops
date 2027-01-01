'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { flagLabel } from '@/lib/constants';
import { Banner, Card, EmptyState, Note, PageHead, Table, Toggle } from '@/components/ui';

type FlagMatrix = Record<string, Record<string, boolean>>;

type FlagsResponse = {
  flags: FlagMatrix;
  tiers: string[];
  flagNames: string[];
};

type MatrixRowProps = {
  flag: string;
  tiers: string[];
  enabled: (tier: string) => boolean;
  saving: string | null;
  messages: Record<string, string>;
  superAdmin: boolean;
  onToggle: (tier: string, v: boolean) => void;
};

function FlagCell(p: {
  cellKey: string;
  label: string;
  on: boolean;
  saving: boolean;
  msg: string;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <td style={{ textAlign: 'center' }}>
      <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
        {p.saving ? (
          <span className="ui-sub">Saving…</span>
        ) : (
          <Toggle label={p.label} checked={p.on} disabled={p.disabled} onChange={p.onChange} />
        )}
        {p.msg && <span className={`ui-sub ${p.msg.startsWith('✓') ? 'ui-ok' : 'ui-err'}`}>{p.msg}</span>}
      </div>
    </td>
  );
}

function FlagMatrixRow(p: MatrixRowProps) {
  return (
    <tr className="ui-tr">
      <td>
        <div style={{ fontWeight: 600 }}>{flagLabel(p.flag)}</div>
        <div className="ui-mono">{p.flag}</div>
      </td>
      {p.tiers.map((tier) => {
        const cellKey = `${p.flag}:${tier}`;
        return (
          <FlagCell
            key={tier}
            cellKey={cellKey}
            label={`${flagLabel(p.flag)} on ${tier}`}
            on={p.enabled(tier)}
            saving={p.saving === cellKey}
            msg={p.messages[cellKey] ?? ''}
            disabled={!p.superAdmin}
            onChange={(v) => p.onToggle(tier, v)}
          />
        );
      })}
    </tr>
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

  if (loading) {
    return (
      <div className="ui-page">
        <PageHead title="Feature flags" />
        <EmptyState title="Loading feature flags…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="ui-page">
        <PageHead title="Feature flags" />
        <Note message={{ ok: false, text: error }} />
      </div>
    );
  }
  if (!data) return null;

  const { flags, tiers, flagNames } = data;

  return (
    <div className="ui-page" style={{ maxWidth: 1200 }}>
      <PageHead title="Feature flags">
        Controls which features are available on each plan tier. Changes take effect immediately.
      </PageHead>
      {!superAdmin && <Banner tone="warn">Read-only view. Super Admin access is needed to switch flags.</Banner>}
      <Card>
        {flagNames.length === 0 ? (
          <EmptyState title="No feature flags are set up yet" />
        ) : (
          <Table headers={['Feature', ...tiers.map((t) => t.charAt(0).toUpperCase() + t.slice(1))]}>
            {flagNames.map((flag) => (
              <FlagMatrixRow
                key={flag}
                flag={flag}
                tiers={tiers}
                enabled={(tier) => flags[flag]?.[tier] ?? false}
                saving={savingCell}
                messages={cellMsg}
                superAdmin={superAdmin}
                onToggle={(tier, v) => void handleToggle(flag, tier, v)}
              />
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
