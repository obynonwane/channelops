'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { FLAG_LABELS } from '@/lib/constants';

// ─── Types ────────────────────────────────────────────────────────────────────

type Org = {
  id: string;
  slug: string;
  name: string;
  plan: string;
  trialEndsAt: string | null;
  trialPausedAt: string | null;
  trialPausedReason: string | null;
  emergencyStopActive: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  stripeCustomerId: string | null;
  createdAt: string;
};

type OrgDetail = Org & {
  members: { id: string; email: string; name: string; orgRole: string | null; createdAt: string }[];
};

type TrialEvent = {
  id: string;
  eventType: string;
  daysAdded: number | null;
  actorRole: string;
  reason: string | null;
  createdAt: string;
};

type OrgFeatureOverride = {
  id: string;
  flag: string;
  enabled: boolean;
  reason: string;
  expiresAt: string | null;
  actorEmail: string | null;
  createdAt: string;
};

type OverrideHistoryItem = {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  reason: string;
  expiresAt: string | null;
  actorEmail: string | null;
  createdAt: string;
};

type GlobalFlags = {
  flags: Record<string, Record<string, boolean>>;
  tiers: string[];
  flagNames: string[];
};

type ImpersonateResult = {
  token: string;
  url: string;
  expiresAt: string;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const PLAN_BADGES: Record<string, { bg: string; label: string }> = {
  trial: { bg: '#9ca3af', label: 'Trial' },
  seat: { bg: '#06b6d4', label: 'Seat' },
  starter: { bg: '#3b82f6', label: 'Starter' },
  pro: { bg: '#8b5cf6', label: 'Pro' },
  growth: { bg: '#10b981', label: 'Growth' },
  scale: { bg: '#f59e0b', label: 'Scale' },
  enterprise: { bg: '#C84000', label: 'Enterprise' },
};

const ASSIGNABLE_PLANS = ['trial', 'seat', 'enterprise'];

const PAUSE_TYPES = [
  { value: 'whatsapp_pending', label: 'WhatsApp approval pending' },
  { value: 'sms_10dlc', label: 'SMS 10DLC registration' },
  { value: 'email_dns', label: 'Email DNS verification' },
  { value: 'teams_approval', label: 'Teams app approval' },
  { value: 'other', label: 'Other' },
];

type Tab = 'overview' | 'trial' | 'billing' | 'featureFlags' | 'overrideHistory' | 'members';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'trial', label: 'Trial' },
  { id: 'billing', label: 'Billing' },
  { id: 'featureFlags', label: 'Feature flags' },
  { id: 'overrideHistory', label: 'Override history' },
  { id: 'members', label: 'Members' },
];

// ─── Small helpers ────────────────────────────────────────────────────────────

function inp(value: string, onChange: (v: string) => void, placeholder: string, type = 'text') {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{
        width: '100%',
        padding: '0.4rem 0.6rem',
        border: '1px solid #D1CEC9',
        borderRadius: 6,
        fontSize: 12,
        boxSizing: 'border-box',
      }}
    />
  );
}

function SectionHead({ children, color = '#C84000' }: { children: React.ReactNode; color?: string }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 700,
        color,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        margin: '1.25rem 0 0.5rem',
      }}
    >
      {children}
    </div>
  );
}

function ActionMsg({ msg, isError }: { msg: string; isError?: boolean }) {
  if (!msg) return null;
  return (
    <div
      style={{
        background: isError ? '#FEE2E2' : '#ECFDF5',
        border: `1px solid ${isError ? '#FECACA' : '#A7F3D0'}`,
        borderRadius: 6,
        padding: '0.5rem 0.75rem',
        marginBottom: '0.75rem',
        fontSize: 12,
        color: isError ? '#991B1B' : '#065F46',
      }}
    >
      {isError ? '✗' : '✓'} {msg}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function OrgsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selected, setSelected] = useState<OrgDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [superAdmin, setSuperAdmin] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('overview');

  // Overview tab state
  const [patchPlan, setPatchPlan] = useState('');
  const [overrides, setOverrides] = useState({ channels: '', seats: '', spaces: '' });
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideExpiry, setOverrideExpiry] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Impersonation modal
  const [impersonateOpen, setImpersonateOpen] = useState(false);
  const [impersonateReason, setImpersonateReason] = useState('');
  const [impersonating, setImpersonating] = useState(false);
  const [impersonateResult, setImpersonateResult] = useState<ImpersonateResult | null>(null);

  // Deletion modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState('');

  // Trial tab state
  const [trialEvents, setTrialEvents] = useState<TrialEvent[]>([]);
  const [trialDaysRemaining, setTrialDaysRemaining] = useState<number | null>(null);
  const [extendDays, setExtendDays] = useState('7');
  const [extendReason, setExtendReason] = useState('');
  const [pauseReason, setPauseReason] = useState('');
  const [pauseType, setPauseType] = useState('other');

  // Billing tab state
  const [creditAmount, setCreditAmount] = useState('');
  const [creditReason, setCreditReason] = useState('');
  const [waiveReason, setWaiveReason] = useState('');
  const [billingMsg, setBillingMsg] = useState('');
  const [billingError, setBillingError] = useState('');
  const [billingWorking, setBillingWorking] = useState(false);

  // Feature flags tab state
  const [globalFlags, setGlobalFlags] = useState<GlobalFlags | null>(null);
  const [orgOverrides, setOrgOverrides] = useState<OrgFeatureOverride[]>([]);
  const [flagsLoading, setFlagsLoading] = useState(false);
  const [flagEditReason, setFlagEditReason] = useState<Record<string, string>>({});
  const [flagEditExpiry, setFlagEditExpiry] = useState<Record<string, string>>({});
  const [flagWorking, setFlagWorking] = useState<string | null>(null);
  const [flagMsg, setFlagMsg] = useState('');

  // Override history tab state
  const [overrideHistory, setOverrideHistory] = useState<OverrideHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
    adminFetch<{ orgs: Org[] }>('/admin/orgs')
      .then((d) => setOrgs(d.orgs))
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  const loadOrg = useCallback(async (id: string) => {
    setActionMsg('');
    setBillingMsg('');
    setBillingError('');
    setFlagMsg('');
    setDeleteResult('');
    setImpersonateResult(null);
    const [d, t] = await Promise.all([
      adminFetch<{ org: OrgDetail; members: OrgDetail['members'] }>(`/admin/orgs/${id}`),
      adminFetch<{ events: TrialEvent[]; daysRemaining: number | null }>(`/admin/orgs/${id}/trial`),
    ]);
    setSelected({ ...d.org, members: d.members });
    setPatchPlan(d.org.plan);
    setOverrides({ channels: '', seats: '', spaces: '' });
    setOverrideReason('');
    setOverrideExpiry('');
    setReason('');
    setTrialEvents(t.events);
    setTrialDaysRemaining(t.daysRemaining);
    setActiveTab('overview');
    setSuspendReason('');
    setExtendReason('');
    setPauseReason('');
    setPauseType('other');
    setCreditAmount('');
    setCreditReason('');
    setWaiveReason('');
    setOrgOverrides([]);
    setOverrideHistory([]);
    setGlobalFlags(null);
  }, []);

  const loadFlagsData = useCallback(async (id: string) => {
    setFlagsLoading(true);
    try {
      const [gf, of_] = await Promise.all([
        adminFetch<GlobalFlags>('/admin/feature-flags'),
        adminFetch<{ overrides: OrgFeatureOverride[] }>(`/admin/orgs/${id}/feature-flags`),
      ]);
      setGlobalFlags(gf);
      setOrgOverrides(of_.overrides);
    } finally {
      setFlagsLoading(false);
    }
  }, []);

  const loadOverrideHistory = useCallback(async (id: string) => {
    setHistoryLoading(true);
    try {
      const d = await adminFetch<{ history: OverrideHistoryItem[] }>(`/admin/orgs/${id}/overrides`);
      setOverrideHistory(d.history);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Load tab-specific data on tab switch
  useEffect(() => {
    if (!selected) return;
    if (activeTab === 'featureFlags' && globalFlags === null && !flagsLoading) {
      void loadFlagsData(selected.id);
    }
    if (activeTab === 'overrideHistory' && overrideHistory.length === 0 && !historyLoading) {
      void loadOverrideHistory(selected.id);
    }
  }, [
    activeTab,
    selected,
    globalFlags,
    flagsLoading,
    overrideHistory.length,
    historyLoading,
    loadFlagsData,
    loadOverrideHistory,
  ]);

  // ── Overview actions ──────────────────────────────────────────────────────

  const saveOrg = async () => {
    if (!selected) return;
    setSaving(true);
    setActionMsg('');
    try {
      const body: Record<string, unknown> = {};
      if (patchPlan !== selected.plan) body['plan'] = patchPlan;
      if (superAdmin) {
        if (overrides.channels !== '') body['planOverrideChannels'] = Number(overrides.channels) || null;
        if (overrides.seats !== '') body['planOverrideSeats'] = Number(overrides.seats) || null;
        if (overrides.spaces !== '') body['planOverrideSpaces'] = Number(overrides.spaces) || null;
        if (overrideReason) body['planOverrideReason'] = overrideReason;
        if (overrideExpiry) body['planOverrideExpiresAt'] = overrideExpiry;
      }
      if (reason) body['reason'] = reason;
      await adminFetch(`/admin/orgs/${selected.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setOrgs((prev) => prev.map((o) => (o.id === selected.id ? { ...o, plan: patchPlan } : o)));
      setSelected((prev) => (prev ? { ...prev, plan: patchPlan } : null));
      setActionMsg('Changes saved');
    } catch (e) {
      setActionMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  const toggleEmergencyStop = async (org: OrgDetail) => {
    const next = !org.emergencyStopActive;
    const msg = next
      ? `Activate emergency stop for ${org.name}? All live sends will be blocked immediately.`
      : `Lift emergency stop for ${org.name}? Sends will resume normally.`;
    if (!confirm(msg)) return;
    try {
      await adminFetch<unknown>(`/admin/orgs/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ emergencyStopActive: next }),
      });
      setSelected((prev) => (prev ? { ...prev, emergencyStopActive: next } : null));
      setOrgs((prev) => prev.map((o) => (o.id === org.id ? { ...o, emergencyStopActive: next } : o)));
      setActionMsg(next ? 'Emergency stop activated' : 'Emergency stop lifted');
    } catch (e) {
      setActionMsg(String(e));
    }
  };

  const suspendOrg = async (org: OrgDetail) => {
    if (!suspendReason.trim()) {
      alert('A reason is required to suspend an organisation.');
      return;
    }
    if (!confirm(`Suspend ${org.name}? This will immediately block all outgoing sends.`)) return;
    try {
      const d = await adminFetch<{ org: OrgDetail }>(`/admin/orgs/${org.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason: suspendReason }),
      });
      setSelected((prev) => (prev ? { ...prev, ...d.org } : null));
      setOrgs((prev) =>
        prev.map((o) => (o.id === org.id ? { ...o, suspendedAt: d.org.suspendedAt, emergencyStopActive: true } : o)),
      );
      setSuspendReason('');
      setActionMsg('Organisation suspended');
    } catch (e) {
      setActionMsg(String(e));
    }
  };

  const unsuspendOrg = async (org: OrgDetail) => {
    if (!confirm(`Remove suspension for ${org.name}?`)) return;
    try {
      const d = await adminFetch<{ org: OrgDetail }>(`/admin/orgs/${org.id}/suspend`, { method: 'DELETE' });
      setSelected((prev) => (prev ? { ...prev, ...d.org } : null));
      setOrgs((prev) =>
        prev.map((o) => (o.id === org.id ? { ...o, suspendedAt: null, emergencyStopActive: false } : o)),
      );
      setActionMsg('Suspension removed');
    } catch (e) {
      setActionMsg(String(e));
    }
  };

  const startImpersonate = async (org: OrgDetail) => {
    if (!impersonateReason.trim()) {
      alert('A reason is required for impersonation.');
      return;
    }
    setImpersonating(true);
    try {
      const d = await adminFetch<ImpersonateResult>(`/admin/orgs/${org.id}/impersonate`, {
        method: 'POST',
        body: JSON.stringify({ reason: impersonateReason }),
      });
      setImpersonateResult(d);
    } catch (e) {
      alert(String(e));
    } finally {
      setImpersonating(false);
    }
  };

  const deleteOrg = async (org: OrgDetail) => {
    if (deleteConfirmName !== org.name) {
      alert('Organisation name does not match.');
      return;
    }
    if (!deleteReason.trim()) {
      alert('A reason is required.');
      return;
    }
    setDeleting(true);
    try {
      const d = await adminFetch<{ requiresApproval: boolean; approvalId: string }>(`/admin/orgs/${org.id}/delete`, {
        method: 'POST',
        body: JSON.stringify({ confirmName: deleteConfirmName, reason: deleteReason }),
      });
      setDeleteResult(`Deletion queued — approval ID: ${d.approvalId}. Requires approval from another Super Admin.`);
      setDeleteConfirmName('');
      setDeleteReason('');
    } catch (e) {
      setDeleteResult(String(e));
    } finally {
      setDeleting(false);
    }
  };

  // ── Trial actions ─────────────────────────────────────────────────────────

  const extendTrial = async (org: OrgDetail) => {
    if (!extendReason.trim()) {
      alert('A reason is required to extend a trial.');
      return;
    }
    const days = parseInt(extendDays, 10);
    if (!days || days < 1) {
      alert('Enter a valid number of days.');
      return;
    }
    try {
      const d = await adminFetch<{ newTrialEnd: string }>(`/admin/orgs/${org.id}/trial/extend`, {
        method: 'POST',
        body: JSON.stringify({ days, reason: extendReason }),
      });
      setSelected((prev) => (prev ? { ...prev, trialEndsAt: d.newTrialEnd } : null));
      setOrgs((prev) => prev.map((o) => (o.id === org.id ? { ...o, trialEndsAt: d.newTrialEnd } : o)));
      const t = await adminFetch<{ events: TrialEvent[]; daysRemaining: number | null }>(`/admin/orgs/${org.id}/trial`);
      setTrialEvents(t.events);
      setTrialDaysRemaining(t.daysRemaining);
      setExtendReason('');
      setActionMsg(`Trial extended by ${days} days`);
    } catch (e) {
      alert(String(e));
    }
  };

  const resetTrial = async (org: OrgDetail) => {
    if (!extendReason.trim()) {
      alert('A reason is required to reset a trial.');
      return;
    }
    if (!confirm(`Reset trial for ${org.name}? Plan will be set back to Trial.`)) return;
    const days = parseInt(extendDays, 10) || 14;
    try {
      const d = await adminFetch<{ newTrialEnd: string }>(`/admin/orgs/${org.id}/trial/reset`, {
        method: 'POST',
        body: JSON.stringify({ days, reason: extendReason }),
      });
      setSelected((prev) => (prev ? { ...prev, trialEndsAt: d.newTrialEnd, plan: 'trial' } : null));
      setOrgs((prev) => prev.map((o) => (o.id === org.id ? { ...o, trialEndsAt: d.newTrialEnd, plan: 'trial' } : o)));
      const t = await adminFetch<{ events: TrialEvent[]; daysRemaining: number | null }>(`/admin/orgs/${org.id}/trial`);
      setTrialEvents(t.events);
      setTrialDaysRemaining(t.daysRemaining);
      setExtendReason('');
      setActionMsg(`Trial reset — ${days} days from now`);
    } catch (e) {
      alert(String(e));
    }
  };

  const pauseTrial = async (org: OrgDetail) => {
    if (!pauseReason.trim()) {
      alert('A reason is required to pause the trial.');
      return;
    }
    try {
      const d = await adminFetch<{ org: Org }>(`/admin/orgs/${org.id}/trial/pause`, {
        method: 'POST',
        body: JSON.stringify({ reason: pauseReason, pauseType }),
      });
      setSelected((prev) =>
        prev ? { ...prev, trialPausedAt: d.org.trialPausedAt, trialPausedReason: d.org.trialPausedReason } : null,
      );
      setPauseReason('');
      setActionMsg('Trial paused');
    } catch (e) {
      alert(String(e));
    }
  };

  const resumeTrial = async (org: OrgDetail) => {
    if (!confirm(`Resume trial for ${org.name}?`)) return;
    try {
      const d = await adminFetch<{ org: Org }>(`/admin/orgs/${org.id}/trial/resume`, { method: 'POST' });
      setSelected((prev) =>
        prev ? { ...prev, trialPausedAt: null, trialPausedReason: null, trialEndsAt: d.org.trialEndsAt } : null,
      );
      setOrgs((prev) => prev.map((o) => (o.id === org.id ? { ...o, trialEndsAt: d.org.trialEndsAt } : o)));
      setActionMsg('Trial resumed');
    } catch (e) {
      alert(String(e));
    }
  };

  // ── Billing actions ───────────────────────────────────────────────────────

  const issueCredit = async (org: OrgDetail) => {
    const dollars = parseFloat(creditAmount);
    if (!dollars || dollars <= 0) {
      setBillingError('Enter a valid dollar amount.');
      return;
    }
    if (!creditReason.trim()) {
      setBillingError('A reason is required.');
      return;
    }
    setBillingWorking(true);
    setBillingMsg('');
    setBillingError('');
    try {
      await adminFetch<unknown>(`/admin/orgs/${org.id}/billing/add-credits`, {
        method: 'POST',
        body: JSON.stringify({ amountCents: Math.round(dollars * 100), reason: creditReason }),
      });
      setCreditAmount('');
      setCreditReason('');
      setBillingMsg(`$${dollars.toFixed(2)} credit issued successfully.`);
    } catch (e) {
      setBillingError(String(e));
    } finally {
      setBillingWorking(false);
    }
  };

  const waiveOverages = async (org: OrgDetail) => {
    if (!waiveReason.trim()) {
      setBillingError('A reason is required.');
      return;
    }
    setBillingWorking(true);
    setBillingMsg('');
    setBillingError('');
    try {
      await adminFetch<unknown>(`/admin/orgs/${org.id}/billing/waive-overages`, {
        method: 'POST',
        body: JSON.stringify({ reason: waiveReason }),
      });
      setWaiveReason('');
      setBillingMsg('Overage charges waived for current billing cycle.');
    } catch (e) {
      setBillingError(String(e));
    } finally {
      setBillingWorking(false);
    }
  };

  // ── Feature flag actions ──────────────────────────────────────────────────

  const setOrgFlag = async (org: OrgDetail, flag: string, enabled: boolean) => {
    const r = flagEditReason[flag] ?? '';
    if (!r.trim()) {
      alert('A reason is required for the override.');
      return;
    }
    const expiry = flagEditExpiry[flag] ?? '';
    setFlagWorking(flag);
    setFlagMsg('');
    try {
      const d = await adminFetch<{ override: OrgFeatureOverride }>(`/admin/orgs/${org.id}/feature-flags`, {
        method: 'POST',
        body: JSON.stringify({ flag, enabled, reason: r, ...(expiry && { expiresAt: expiry }) }),
      });
      setOrgOverrides((prev) => {
        const without = prev.filter((o) => o.flag !== flag);
        return [...without, d.override];
      });
      setFlagMsg(`Override set: ${flag} = ${enabled ? 'enabled' : 'disabled'}`);
    } catch (e) {
      setFlagMsg(String(e));
    } finally {
      setFlagWorking(null);
    }
  };

  const removeOrgFlag = async (org: OrgDetail, flag: string) => {
    if (!confirm(`Remove override for ${flag}? The org will fall back to plan defaults.`)) return;
    setFlagWorking(flag);
    try {
      await adminFetch<unknown>(`/admin/orgs/${org.id}/feature-flags/${flag}`, { method: 'DELETE' });
      setOrgOverrides((prev) => prev.filter((o) => o.flag !== flag));
      setFlagMsg(`Override removed: ${flag}`);
    } catch (e) {
      setFlagMsg(String(e));
    } finally {
      setFlagWorking(null);
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const filteredOrgs = search
    ? orgs.filter((o) => o.name.toLowerCase().includes(search.toLowerCase()) || o.slug.includes(search.toLowerCase()))
    : orgs;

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
          Loading organisations…
        </div>
      </div>
    );
  if (error) return <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>;

  return (
    <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'flex-start' }}>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>

      {/* ── Org list ─────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#0F0E0C' }}>
            Organisations <span style={{ color: '#888', fontWeight: 400, fontSize: 14 }}>({filteredOrgs.length})</span>
          </h1>
          <input
            type="text"
            placeholder="Search by name or slug…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #D1CEC9',
              borderRadius: 6,
              fontSize: 13,
              width: 220,
            }}
          />
        </div>
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Organisation</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Plan</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Trial ends</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrgs.map((org) => {
                const badge = PLAN_BADGES[org.plan] ?? { bg: '#999', label: org.plan };
                const isSuspended = !!org.suspendedAt;
                return (
                  <tr
                    key={org.id}
                    onClick={() => void loadOrg(org.id)}
                    style={{
                      borderBottom: '1px solid #E5E3DF',
                      cursor: 'pointer',
                      background: selected?.id === org.id ? '#FFF8F5' : isSuspended ? '#FFF5F5' : undefined,
                    }}
                  >
                    <td style={{ padding: '0.65rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: '#0F0E0C' }}>{org.name}</div>
                      <div style={{ color: '#888', fontSize: 11, marginTop: 1 }}>/{org.slug}</div>
                    </td>
                    <td style={{ padding: '0.65rem 1rem' }}>
                      <span
                        style={{
                          background: badge.bg,
                          color: '#fff',
                          padding: '2px 9px',
                          borderRadius: 20,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td style={{ padding: '0.65rem 1rem', color: '#666', fontSize: 12 }}>
                      {org.trialEndsAt ? new Date(org.trialEndsAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: '0.65rem 1rem', fontSize: 12 }}>
                      {isSuspended && <span style={{ color: '#DC2626', fontWeight: 700 }}>Suspended</span>}
                      {!isSuspended && org.emergencyStopActive && (
                        <span style={{ color: '#C84000', fontWeight: 700 }}>⏹ Stopped</span>
                      )}
                      {!isSuspended && !org.emergencyStopActive && org.trialPausedAt && (
                        <span style={{ color: '#f59e0b', fontWeight: 700 }}>⏸ Trial paused</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredOrgs.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: '2rem', textAlign: 'center', color: '#888', fontSize: 13 }}>
                    {search ? 'No organisations match that search' : 'No organisations yet'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Detail panel ─────────────────────────────────────────────────── */}
      {selected && (
        <div
          style={{
            width: 440,
            background: '#fff',
            border: '1px solid #E5E3DF',
            borderRadius: 8,
            padding: '1.5rem',
            flexShrink: 0,
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '0.25rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{selected.name}</h3>
            <button
              onClick={() => setSelected(null)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#aaa',
                fontSize: 18,
                lineHeight: 1,
                padding: '0 0 0 0.5rem',
              }}
            >
              ×
            </button>
          </div>
          <p style={{ margin: '0 0 4px', color: '#888', fontSize: 12 }}>/{selected.slug}</p>

          {/* Plan badge */}
          {(() => {
            const b = PLAN_BADGES[selected.plan] ?? { bg: '#999', label: selected.plan };
            return (
              <span
                style={{
                  background: b.bg,
                  color: '#fff',
                  padding: '2px 9px',
                  borderRadius: 20,
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'inline-block',
                  marginBottom: '0.5rem',
                }}
              >
                {b.label}
              </span>
            );
          })()}

          {/* Suspension banner */}
          {selected.suspendedAt && (
            <div
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                borderRadius: 6,
                padding: '0.6rem 0.75rem',
                marginBottom: '0.75rem',
                fontSize: 12,
                color: '#991B1B',
              }}
            >
              <strong>Suspended</strong> on {new Date(selected.suspendedAt).toLocaleDateString()}
              {selected.suspendedReason && (
                <>
                  <br />
                  {selected.suspendedReason}
                </>
              )}
            </div>
          )}

          <ActionMsg msg={actionMsg} isError={actionMsg.startsWith('Error') || actionMsg.includes('failed')} />

          {/* Tab bar */}
          <div
            style={{
              display: 'flex',
              borderBottom: '1px solid #E5E3DF',
              marginBottom: '1rem',
              flexWrap: 'wrap',
              gap: '0 0',
            }}
          >
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: '0.4rem 0.7rem',
                  fontSize: 11,
                  fontWeight: activeTab === tab.id ? 700 : 400,
                  color: activeTab === tab.id ? '#C84000' : '#666',
                  background: 'none',
                  border: 'none',
                  borderBottom: activeTab === tab.id ? '2px solid #C84000' : '2px solid transparent',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── Tab: Overview ─────────────────────────────────────────────── */}
          {activeTab === 'overview' && (
            <>
              {/* Plan */}
              <div style={{ marginBottom: '0.75rem' }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#555', marginBottom: 5 }}>
                  Plan
                </label>
                <select
                  value={patchPlan}
                  onChange={(e) => setPatchPlan(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.6rem',
                    border: '1px solid #D1CEC9',
                    borderRadius: 6,
                    fontSize: 13,
                  }}
                >
                  {Object.entries(PLAN_BADGES)
                    .filter(([p]) => ASSIGNABLE_PLANS.includes(p) || p === selected.plan)
                    .map(([p, b]) => (
                      <option key={p} value={p}>
                        {b.label}
                      </option>
                    ))}
                </select>
              </div>

              {/* Limit overrides — super admin only */}
              {superAdmin && (
                <>
                  <SectionHead>Limit overrides</SectionHead>
                  {(
                    [
                      { label: 'Channel limit', key: 'channels' as const, placeholder: 'e.g. 500' },
                      { label: 'Seat limit', key: 'seats' as const, placeholder: 'e.g. 50' },
                      { label: 'Space limit', key: 'spaces' as const, placeholder: 'e.g. 20' },
                    ] as const
                  ).map(({ label, key, placeholder }) => (
                    <div key={key} style={{ marginBottom: '0.55rem' }}>
                      <label
                        style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#666', marginBottom: 3 }}
                      >
                        {label} <span style={{ color: '#aaa', fontWeight: 400 }}>(blank = plan default)</span>
                      </label>
                      <input
                        type="number"
                        value={overrides[key]}
                        onChange={(e) => setOverrides((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder={placeholder}
                        style={{
                          width: '100%',
                          padding: '0.35rem 0.6rem',
                          border: '1px solid #D1CEC9',
                          borderRadius: 6,
                          fontSize: 12,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  ))}
                  <div style={{ marginBottom: '0.55rem' }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#666', marginBottom: 3 }}>
                      Override reason
                    </label>
                    {inp(overrideReason, setOverrideReason, 'e.g. Sales commitment')}
                  </div>
                  <div style={{ marginBottom: '0.75rem' }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#666', marginBottom: 3 }}>
                      Override expiry (optional)
                    </label>
                    <input
                      type="date"
                      value={overrideExpiry}
                      onChange={(e) => setOverrideExpiry(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.35rem 0.6rem',
                        border: '1px solid #D1CEC9',
                        borderRadius: 6,
                        fontSize: 12,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                </>
              )}

              <div style={{ marginBottom: '0.75rem' }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#666', marginBottom: 3 }}>
                  Reason <span style={{ color: '#aaa', fontWeight: 400 }}>(optional, logged)</span>
                </label>
                {inp(reason, setReason, 'e.g. Sales request — tier upgrade')}
              </div>

              <button
                onClick={() => void saveOrg()}
                disabled={saving}
                style={{
                  width: '100%',
                  padding: '0.6rem',
                  background: '#C84000',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: saving ? 'not-allowed' : 'pointer',
                  opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>

              {/* Impersonate */}
              <SectionHead color="#374151">Impersonation</SectionHead>
              {impersonateResult ? (
                <div
                  style={{
                    background: '#F0FDF4',
                    border: '1px solid #A7F3D0',
                    borderRadius: 6,
                    padding: '0.75rem',
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#065F46', marginBottom: 4 }}>Impersonation link ready</div>
                  <div style={{ color: '#555', fontSize: 11, marginBottom: 6 }}>
                    Expires {new Date(impersonateResult.expiresAt).toLocaleString()}
                  </div>
                  <a
                    href={impersonateResult.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#C84000', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}
                  >
                    Open in new tab →
                  </a>
                  <button
                    onClick={() => setImpersonateResult(null)}
                    style={{
                      display: 'block',
                      marginTop: 8,
                      fontSize: 11,
                      color: '#aaa',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              ) : impersonateOpen ? (
                <div
                  style={{ background: '#F9F8F6', border: '1px solid #E5E3DF', borderRadius: 6, padding: '0.75rem' }}
                >
                  <div style={{ marginBottom: '0.5rem' }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}>
                      Reason for impersonation
                    </label>
                    {inp(impersonateReason, setImpersonateReason, 'e.g. Debugging customer report')}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      onClick={() => void startImpersonate(selected)}
                      disabled={impersonating || !impersonateReason.trim()}
                      style={{
                        flex: 1,
                        padding: '0.45rem',
                        background: '#374151',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: impersonating || !impersonateReason.trim() ? 'not-allowed' : 'pointer',
                        opacity: impersonating || !impersonateReason.trim() ? 0.6 : 1,
                      }}
                    >
                      {impersonating ? 'Getting link…' : 'Get link'}
                    </button>
                    <button
                      onClick={() => {
                        setImpersonateOpen(false);
                        setImpersonateReason('');
                      }}
                      style={{
                        flex: 1,
                        padding: '0.45rem',
                        background: '#fff',
                        color: '#555',
                        border: '1px solid #D1CEC9',
                        borderRadius: 6,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setImpersonateOpen(true)}
                  style={{
                    width: '100%',
                    padding: '0.5rem',
                    background: '#fff',
                    color: '#374151',
                    border: '1px solid #D1CEC9',
                    borderRadius: 6,
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Impersonate org
                </button>
              )}

              {/* Emergency stop — super admin only */}
              {superAdmin && (
                <>
                  <SectionHead color="#C84000">Emergency stop</SectionHead>
                  <p style={{ margin: '0 0 0.6rem', fontSize: 12, color: '#666', lineHeight: 1.5 }}>
                    {selected.emergencyStopActive
                      ? 'All live sends are currently blocked.'
                      : 'Immediately block all outgoing sends.'}
                  </p>
                  <button
                    onClick={() => void toggleEmergencyStop(selected)}
                    style={{
                      width: '100%',
                      padding: '0.5rem',
                      background: selected.emergencyStopActive ? '#059669' : '#DC2626',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 6,
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {selected.emergencyStopActive ? 'Lift emergency stop' : 'Activate emergency stop'}
                  </button>
                </>
              )}

              {/* Suspension — super admin only */}
              {superAdmin && (
                <>
                  <SectionHead color="#DC2626">Suspension</SectionHead>
                  {selected.suspendedAt ? (
                    <button
                      onClick={() => void unsuspendOrg(selected)}
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        background: '#059669',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Remove suspension
                    </button>
                  ) : (
                    <>
                      <div style={{ marginBottom: '0.5rem' }}>
                        {inp(suspendReason, setSuspendReason, 'Reason for suspension (required)')}
                      </div>
                      <button
                        onClick={() => void suspendOrg(selected)}
                        disabled={!suspendReason.trim()}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          background: '#DC2626',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: suspendReason.trim() ? 'pointer' : 'not-allowed',
                          opacity: suspendReason.trim() ? 1 : 0.5,
                        }}
                      >
                        Suspend organisation
                      </button>
                    </>
                  )}
                </>
              )}

              {/* Delete org — super admin only */}
              {superAdmin && (
                <>
                  <SectionHead color="#DC2626">Delete organisation</SectionHead>
                  {deleteResult ? (
                    <div
                      style={{
                        background: '#FEF3C7',
                        border: '1px solid #FDE68A',
                        borderRadius: 6,
                        padding: '0.75rem',
                        fontSize: 12,
                        color: '#92400E',
                      }}
                    >
                      {deleteResult}
                    </div>
                  ) : deleteOpen ? (
                    <div
                      style={{
                        background: '#FEF2F2',
                        border: '1px solid #FECACA',
                        borderRadius: 6,
                        padding: '0.75rem',
                      }}
                    >
                      <p style={{ margin: '0 0 0.6rem', fontSize: 12, color: '#991B1B', fontWeight: 600 }}>
                        ⚠ This will queue for dual approval. A second Super Admin must approve before deletion executes.
                      </p>
                      <div style={{ marginBottom: '0.5rem' }}>
                        <label
                          style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}
                        >
                          Type <strong>{selected.name}</strong> to confirm
                        </label>
                        {inp(deleteConfirmName, setDeleteConfirmName, selected.name)}
                      </div>
                      <div style={{ marginBottom: '0.5rem' }}>
                        <label
                          style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}
                        >
                          Reason
                        </label>
                        {inp(deleteReason, setDeleteReason, 'Why is this org being deleted?')}
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => void deleteOrg(selected)}
                          disabled={deleting || deleteConfirmName !== selected.name || !deleteReason.trim()}
                          style={{
                            flex: 1,
                            padding: '0.45rem',
                            background: '#DC2626',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 6,
                            fontWeight: 700,
                            fontSize: 12,
                            cursor:
                              !deleting && deleteConfirmName === selected.name && deleteReason.trim()
                                ? 'pointer'
                                : 'not-allowed',
                            opacity: !deleting && deleteConfirmName === selected.name && deleteReason.trim() ? 1 : 0.5,
                          }}
                        >
                          {deleting ? 'Queueing…' : 'Queue deletion'}
                        </button>
                        <button
                          onClick={() => {
                            setDeleteOpen(false);
                            setDeleteConfirmName('');
                            setDeleteReason('');
                          }}
                          style={{
                            flex: 1,
                            padding: '0.45rem',
                            background: '#fff',
                            color: '#555',
                            border: '1px solid #D1CEC9',
                            borderRadius: 6,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteOpen(true)}
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        background: '#fff',
                        color: '#DC2626',
                        border: '1px solid #FECACA',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Delete organisation…
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {/* ── Tab: Trial ────────────────────────────────────────────────── */}
          {activeTab === 'trial' && (
            <div>
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
                  Current plan: <strong style={{ textTransform: 'capitalize' }}>{selected.plan}</strong>
                </div>
                {selected.trialEndsAt && (
                  <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
                    Trial ends: <strong>{new Date(selected.trialEndsAt).toLocaleDateString()}</strong>
                    {trialDaysRemaining !== null && (
                      <span style={{ color: trialDaysRemaining <= 3 ? '#DC2626' : '#059669', marginLeft: 6 }}>
                        ({trialDaysRemaining}d remaining)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Trial pause/resume */}
              {selected.trialPausedAt ? (
                <div
                  style={{
                    background: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    borderRadius: 6,
                    padding: '0.75rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 12, color: '#92400E', marginBottom: 4 }}>⏸ Trial paused</div>
                  {selected.trialPausedReason && (
                    <div style={{ fontSize: 12, color: '#555', marginBottom: 8 }}>{selected.trialPausedReason}</div>
                  )}
                  <button
                    onClick={() => void resumeTrial(selected)}
                    style={{
                      padding: '0.4rem 1rem',
                      background: '#059669',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 6,
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    Resume trial
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    background: '#F9F8F6',
                    border: '1px solid #E5E3DF',
                    borderRadius: 6,
                    padding: '0.75rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#555', marginBottom: '0.5rem' }}>
                    Pause trial
                  </div>
                  <div style={{ marginBottom: '0.4rem' }}>
                    {inp(pauseReason, setPauseReason, 'Reason for pausing (required)')}
                  </div>
                  <div style={{ marginBottom: '0.5rem' }}>
                    <select
                      value={pauseType}
                      onChange={(e) => setPauseType(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.4rem 0.6rem',
                        border: '1px solid #D1CEC9',
                        borderRadius: 6,
                        fontSize: 12,
                      }}
                    >
                      {PAUSE_TYPES.map((pt) => (
                        <option key={pt.value} value={pt.value}>
                          {pt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    onClick={() => void pauseTrial(selected)}
                    disabled={!pauseReason.trim()}
                    style={{
                      padding: '0.4rem 1rem',
                      background: '#f59e0b',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 6,
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: pauseReason.trim() ? 'pointer' : 'not-allowed',
                      opacity: pauseReason.trim() ? 1 : 0.5,
                    }}
                  >
                    Pause trial
                  </button>
                </div>
              )}

              {/* Extend / reset */}
              <SectionHead>Extend trial</SectionHead>
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', alignItems: 'center' }}>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  style={{
                    width: 70,
                    padding: '0.4rem 0.5rem',
                    border: '1px solid #D1CEC9',
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                />
                <span style={{ fontSize: 12, color: '#666' }}>days</span>
              </div>
              <div style={{ marginBottom: '0.5rem' }}>{inp(extendReason, setExtendReason, 'Reason (required)')}</div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  onClick={() => void extendTrial(selected)}
                  disabled={!extendReason.trim()}
                  style={{
                    flex: 1,
                    padding: '0.5rem',
                    background: '#C84000',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: extendReason.trim() ? 'pointer' : 'not-allowed',
                    opacity: extendReason.trim() ? 1 : 0.5,
                  }}
                >
                  Extend
                </button>
                {superAdmin && (
                  <button
                    onClick={() => void resetTrial(selected)}
                    disabled={!extendReason.trim()}
                    style={{
                      flex: 1,
                      padding: '0.5rem',
                      background: '#fff',
                      color: '#DC2626',
                      border: '1px solid #FECACA',
                      borderRadius: 6,
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: extendReason.trim() ? 'pointer' : 'not-allowed',
                      opacity: extendReason.trim() ? 1 : 0.5,
                    }}
                  >
                    Reset trial
                  </button>
                )}
              </div>

              {/* Trial history */}
              {trialEvents.length > 0 && (
                <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid #E5E3DF' }}>
                  <SectionHead color="#555">Trial history</SectionHead>
                  {trialEvents.map((ev) => (
                    <div key={ev.id} style={{ fontSize: 11, color: '#555', marginBottom: 8, lineHeight: 1.5 }}>
                      <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{ev.eventType}</span>
                      {ev.daysAdded != null && ` (+${ev.daysAdded}d)`}
                      {' · '}
                      <span style={{ color: '#aaa' }}>
                        {new Date(ev.createdAt).toLocaleDateString()} by {ev.actorRole}
                      </span>
                      {ev.reason && <div style={{ color: '#888', fontStyle: 'italic' }}>{ev.reason}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Billing ──────────────────────────────────────────────── */}
          {activeTab === 'billing' && (
            <div>
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
                  Plan: <strong style={{ textTransform: 'capitalize' }}>{selected.plan}</strong>
                </div>
                {selected.stripeCustomerId ? (
                  <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
                    Stripe:{' '}
                    <code style={{ fontSize: 11, background: '#F9F8F6', padding: '1px 5px', borderRadius: 3 }}>
                      {selected.stripeCustomerId}
                    </code>{' '}
                    <a
                      href={`https://dashboard.stripe.com${process.env['NEXT_PUBLIC_STRIPE_MODE'] === 'test' ? '/test' : ''}/customers/${selected.stripeCustomerId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#C84000', fontSize: 11, fontWeight: 700 }}
                    >
                      Open in Stripe →
                    </a>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#aaa' }}>No Stripe customer attached.</div>
                )}
              </div>

              {billingMsg && <ActionMsg msg={billingMsg} />}
              {billingError && <ActionMsg msg={billingError} isError />}

              {superAdmin ? (
                <>
                  {/* Issue credit */}
                  <SectionHead>Issue credit</SectionHead>
                  <div
                    style={{
                      background: '#F9F8F6',
                      border: '1px solid #E5E3DF',
                      borderRadius: 6,
                      padding: '0.75rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div style={{ marginBottom: '0.5rem' }}>
                      <label
                        style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}
                      >
                        Amount (USD)
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={creditAmount}
                        onChange={(e) => setCreditAmount(e.target.value)}
                        placeholder="e.g. 50.00"
                        style={{
                          width: '100%',
                          padding: '0.4rem 0.6rem',
                          border: '1px solid #D1CEC9',
                          borderRadius: 6,
                          fontSize: 12,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div style={{ marginBottom: '0.5rem' }}>
                      <label
                        style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}
                      >
                        Reason
                      </label>
                      {inp(creditReason, setCreditReason, 'e.g. Service disruption compensation')}
                    </div>
                    <button
                      onClick={() => void issueCredit(selected)}
                      disabled={billingWorking}
                      style={{
                        padding: '0.45rem 1.25rem',
                        background: '#059669',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: billingWorking ? 'not-allowed' : 'pointer',
                        opacity: billingWorking ? 0.7 : 1,
                      }}
                    >
                      {billingWorking ? 'Processing…' : 'Issue credit'}
                    </button>
                  </div>

                  {/* Waive overages */}
                  <SectionHead>Waive overages</SectionHead>
                  <div
                    style={{ background: '#F9F8F6', border: '1px solid #E5E3DF', borderRadius: 6, padding: '0.75rem' }}
                  >
                    <div style={{ marginBottom: '0.5rem' }}>
                      <label
                        style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}
                      >
                        Reason
                      </label>
                      {inp(waiveReason, setWaiveReason, 'e.g. New customer onboarding exception')}
                    </div>
                    <button
                      onClick={() => void waiveOverages(selected)}
                      disabled={billingWorking}
                      style={{
                        padding: '0.45rem 1.25rem',
                        background: '#374151',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: billingWorking ? 'not-allowed' : 'pointer',
                        opacity: billingWorking ? 0.7 : 1,
                      }}
                    >
                      {billingWorking ? 'Processing…' : 'Waive overages'}
                    </button>
                  </div>
                </>
              ) : (
                <div style={{ padding: '1rem', background: '#F9F8F6', borderRadius: 6, fontSize: 13, color: '#666' }}>
                  Super Admin access required to manage billing actions.
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Feature Flags ────────────────────────────────────────── */}
          {activeTab === 'featureFlags' && (
            <div>
              {flagsLoading ? (
                <p style={{ fontSize: 13, color: '#666' }}>Loading flags…</p>
              ) : (
                <>
                  {flagMsg && (
                    <ActionMsg msg={flagMsg} isError={flagMsg.startsWith('Error') || flagMsg.includes('failed')} />
                  )}
                  {!superAdmin && (
                    <div
                      style={{
                        background: '#F9F8F6',
                        borderRadius: 6,
                        padding: '0.6rem 0.75rem',
                        marginBottom: '0.75rem',
                        fontSize: 12,
                        color: '#666',
                      }}
                    >
                      Read-only view. Super Admin access required to set overrides.
                    </div>
                  )}
                  {(globalFlags?.flagNames ?? []).map((flag) => {
                    const globalDefault = globalFlags?.flags[flag]?.[selected.plan] ?? false;
                    const orgOverride = orgOverrides.find((o) => o.flag === flag);
                    const effectiveValue = orgOverride !== undefined ? orgOverride.enabled : globalDefault;

                    return (
                      <div
                        key={flag}
                        style={{ marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid #E5E3DF' }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            marginBottom: 4,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C' }}>
                              {FLAG_LABELS[flag] ?? flag}
                            </div>
                            <div style={{ fontSize: 11, color: '#aaa', fontFamily: 'monospace' }}>{flag}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 11, color: '#aaa', marginBottom: 2 }}>
                              Plan default:{' '}
                              <strong style={{ color: globalDefault ? '#059669' : '#DC2626' }}>
                                {globalDefault ? 'ON' : 'OFF'}
                              </strong>
                            </div>
                            {orgOverride !== undefined && (
                              <div
                                style={{ fontSize: 11, color: effectiveValue ? '#059669' : '#DC2626', fontWeight: 700 }}
                              >
                                Override: {effectiveValue ? 'ON' : 'OFF'}
                              </div>
                            )}
                          </div>
                        </div>

                        {orgOverride && (
                          <div style={{ fontSize: 11, color: '#888', marginBottom: 6, lineHeight: 1.5 }}>
                            Set {new Date(orgOverride.createdAt).toLocaleDateString()}
                            {orgOverride.actorEmail && ` by ${orgOverride.actorEmail}`}
                            {orgOverride.reason && ` — ${orgOverride.reason}`}
                            {orgOverride.expiresAt &&
                              ` (expires ${new Date(orgOverride.expiresAt).toLocaleDateString()})`}
                          </div>
                        )}

                        {superAdmin && (
                          <>
                            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem' }}>
                              <input
                                type="text"
                                placeholder="Reason for override (required)"
                                value={flagEditReason[flag] ?? ''}
                                onChange={(e) => setFlagEditReason((prev) => ({ ...prev, [flag]: e.target.value }))}
                                style={{
                                  flex: 1,
                                  padding: '0.3rem 0.5rem',
                                  border: '1px solid #D1CEC9',
                                  borderRadius: 5,
                                  fontSize: 11,
                                  boxSizing: 'border-box',
                                }}
                              />
                              <input
                                type="date"
                                title="Expiry date (optional)"
                                value={flagEditExpiry[flag] ?? ''}
                                onChange={(e) => setFlagEditExpiry((prev) => ({ ...prev, [flag]: e.target.value }))}
                                style={{
                                  width: 120,
                                  padding: '0.3rem 0.5rem',
                                  border: '1px solid #D1CEC9',
                                  borderRadius: 5,
                                  fontSize: 11,
                                }}
                              />
                            </div>
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                              <button
                                onClick={() => void setOrgFlag(selected, flag, true)}
                                disabled={flagWorking === flag}
                                style={{
                                  flex: 1,
                                  padding: '0.3rem',
                                  background: effectiveValue ? '#D1FAE5' : '#fff',
                                  color: '#059669',
                                  border: '1px solid #A7F3D0',
                                  borderRadius: 5,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Force ON
                              </button>
                              <button
                                onClick={() => void setOrgFlag(selected, flag, false)}
                                disabled={flagWorking === flag}
                                style={{
                                  flex: 1,
                                  padding: '0.3rem',
                                  background: !effectiveValue && orgOverride ? '#FEE2E2' : '#fff',
                                  color: '#DC2626',
                                  border: '1px solid #FECACA',
                                  borderRadius: 5,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Force OFF
                              </button>
                              {orgOverride && (
                                <button
                                  onClick={() => void removeOrgFlag(selected, flag)}
                                  disabled={flagWorking === flag}
                                  style={{
                                    flex: 1,
                                    padding: '0.3rem',
                                    background: '#fff',
                                    color: '#555',
                                    border: '1px solid #D1CEC9',
                                    borderRadius: 5,
                                    fontSize: 11,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {flagWorking === flag ? '…' : 'Clear'}
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                  {(globalFlags?.flagNames ?? []).length === 0 && (
                    <p style={{ fontSize: 13, color: '#aaa' }}>No feature flags configured yet.</p>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Tab: Override History ─────────────────────────────────────── */}
          {activeTab === 'overrideHistory' && (
            <div>
              {historyLoading ? (
                <p style={{ fontSize: 13, color: '#666' }}>Loading history…</p>
              ) : overrideHistory.length === 0 ? (
                <p style={{ fontSize: 13, color: '#aaa' }}>No override history for this organisation.</p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  {overrideHistory.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        borderBottom: '1px solid #E5E3DF',
                        paddingBottom: '0.75rem',
                        marginBottom: '0.75rem',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                        <span style={{ fontWeight: 700, color: '#0F0E0C' }}>{item.field}</span>
                        <span style={{ color: '#aaa', fontSize: 11 }}>
                          {new Date(item.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div style={{ color: '#555', marginBottom: 2 }}>
                        <span style={{ color: '#DC2626' }}>{item.oldValue ?? 'plan default'}</span>
                        {' → '}
                        <span style={{ color: '#059669' }}>{item.newValue ?? 'plan default'}</span>
                      </div>
                      {item.reason && (
                        <div style={{ color: '#888', fontStyle: 'italic', marginBottom: 2 }}>{item.reason}</div>
                      )}
                      {item.expiresAt && (
                        <div style={{ color: '#aaa', fontSize: 11 }}>
                          Expires {new Date(item.expiresAt).toLocaleDateString()}
                        </div>
                      )}
                      {item.actorEmail && <div style={{ color: '#aaa', fontSize: 11 }}>by {item.actorEmail}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Members ──────────────────────────────────────────────── */}
          {activeTab === 'members' && (
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#555',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginBottom: '0.5rem',
                }}
              >
                Members ({selected.members.length})
              </div>
              {selected.members.length === 0 ? (
                <p style={{ fontSize: 12, color: '#aaa', margin: 0 }}>No members</p>
              ) : (
                selected.members.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      fontSize: 12,
                      color: '#555',
                      marginBottom: 6,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div>{m.email}</div>
                      <div style={{ color: '#aaa', fontSize: 11 }}>
                        Joined {new Date(m.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    {m.orgRole && <span style={{ color: '#C84000', fontWeight: 600, fontSize: 11 }}>{m.orgRole}</span>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
