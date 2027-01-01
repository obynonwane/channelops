'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { FLAG_LABELS } from '@/lib/constants';
import { Banner, Btn, EmptyState, Pill, TextArea, TextBox } from '@/components/ui';
import type { GlobalFlags, OrgCtx, OrgFeatureOverride } from './types';

type FlagData = { global: GlobalFlags; overrides: OrgFeatureOverride[] };

function useFlagData(orgId: string) {
  const [data, setData] = useState<FlagData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [global, of] = await Promise.all([
        adminFetch<GlobalFlags>('/admin/feature-flags'),
        adminFetch<{ overrides: OrgFeatureOverride[] }>(`/admin/orgs/${orgId}/feature-flags`),
      ]);
      setData({ global, overrides: of.overrides });
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [orgId]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, setData, loading, error };
}

type RowProps = {
  flag: string;
  plan: string;
  global: GlobalFlags;
  override: OrgFeatureOverride | undefined;
  superAdmin: boolean;
  working: boolean;
  set: (enabled: boolean, reason: string, expiry: string) => void;
  clear: () => void;
};

function FlagState({ on }: { on: boolean }) {
  return <Pill tone={on ? 'good' : 'bad'}>{on ? 'On' : 'Off'}</Pill>;
}

function FlagControls(p: RowProps) {
  const [reason, setReason] = useState('');
  const [expiry, setExpiry] = useState('');
  return (
    <div className="ui-stack" style={{ marginTop: 10 }}>
      <TextArea
        rows={2}
        placeholder="Reason for override (required)"
        aria-label={`Reason for override, ${p.flag}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextBox
          type="date"
          title="Expiry date (optional)"
          aria-label={`Expiry date, ${p.flag}`}
          style={{ width: 150 }}
          value={expiry}
          onChange={(e) => setExpiry(e.target.value)}
        />
        <Btn small variant="secondary" disabled={p.working} onClick={() => p.set(true, reason, expiry)}>
          Force on
        </Btn>
        <Btn small variant="secondary" disabled={p.working} onClick={() => p.set(false, reason, expiry)}>
          Force off
        </Btn>
        {p.override && (
          <Btn small variant="danger" disabled={p.working} onClick={p.clear}>
            {p.working ? '…' : 'Clear'}
          </Btn>
        )}
      </div>
    </div>
  );
}

function OverrideNote({ override: o }: { override: OrgFeatureOverride }) {
  return (
    <div className="ui-sub" style={{ marginTop: 6 }}>
      Set {new Date(o.createdAt).toLocaleDateString()}
      {o.actorEmail && ` by ${o.actorEmail}`}
      {o.reason && ` — ${o.reason}`}
      {o.expiresAt && ` (expires ${new Date(o.expiresAt).toLocaleDateString()})`}
    </div>
  );
}

function FlagRow(p: RowProps) {
  const planDefault = p.global.flags[p.flag]?.[p.plan] ?? false;
  return (
    <div className="ui-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="ui-row-label">{FLAG_LABELS[p.flag] ?? p.flag}</div>
          <div className="ui-mono">{p.flag}</div>
        </div>
        <div style={{ textAlign: 'right', display: 'grid', gap: 4, justifyItems: 'end' }}>
          <span className="ui-sub">
            Plan default <FlagState on={planDefault} />
          </span>
          {p.override && (
            <span className="ui-sub">
              Override <FlagState on={p.override.enabled} />
            </span>
          )}
        </div>
      </div>
      {p.override && <OverrideNote override={p.override} />}
      {p.superAdmin && <FlagControls {...p} />}
    </div>
  );
}

export function FlagsTab({ ctx }: { ctx: OrgCtx }) {
  const { org, superAdmin } = ctx;
  const { data, setData, loading, error } = useFlagData(org.id);
  const [working, setWorking] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const setFlag = async (flag: string, enabled: boolean, reason: string, expiry: string) => {
    if (!reason.trim()) {
      alert('A reason is required for the override.');
      return;
    }
    setWorking(flag);
    setMessage('');
    try {
      const d = await adminFetch<{ override: OrgFeatureOverride }>(`/admin/orgs/${org.id}/feature-flags`, {
        method: 'POST',
        body: JSON.stringify({ flag, enabled, reason, ...(expiry && { expiresAt: expiry }) }),
      });
      setData((prev) => prev && { ...prev, overrides: [...prev.overrides.filter((o) => o.flag !== flag), d.override] });
      setMessage(`Override set: ${flag} = ${enabled ? 'enabled' : 'disabled'}`);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setWorking(null);
    }
  };

  const clearFlag = async (flag: string) => {
    if (!confirm(`Remove override for ${flag}? The org will fall back to plan defaults.`)) return;
    setWorking(flag);
    try {
      await adminFetch<unknown>(`/admin/orgs/${org.id}/feature-flags/${flag}`, { method: 'DELETE' });
      setData((prev) => prev && { ...prev, overrides: prev.overrides.filter((o) => o.flag !== flag) });
      setMessage(`Override removed: ${flag}`);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setWorking(null);
    }
  };

  if (loading) return <EmptyState title="Loading flags…" />;
  if (error) return <Banner tone="bad">{error}</Banner>;
  const names = data?.global.flagNames ?? [];
  return (
    <div>
      <div className="ui-card-pad" style={{ paddingBottom: 0 }}>
        {message && <Banner tone={/Error|failed/.test(message) ? 'bad' : 'good'}>{message}</Banner>}
        {!superAdmin && <Banner tone="idle">Read-only view. Super Admin access is needed to set overrides.</Banner>}
      </div>
      {names.length === 0 ? (
        <EmptyState title="No feature flags are set up yet" />
      ) : (
        data &&
        names.map((flag) => (
          <FlagRow
            key={flag}
            flag={flag}
            plan={org.plan}
            global={data.global}
            override={data.overrides.find((o) => o.flag === flag)}
            superAdmin={superAdmin}
            working={working === flag}
            set={(enabled, reason, expiry) => void setFlag(flag, enabled, reason, expiry)}
            clear={() => void clearFlag(flag)}
          />
        ))
      )}
    </div>
  );
}
