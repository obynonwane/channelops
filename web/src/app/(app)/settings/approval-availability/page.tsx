'use client';

import { useState, useEffect } from 'react';
import { approvalAvailability, type OrgMember } from '../../../../lib/api';

export default function ApprovalAvailabilityPage() {
  const [available, setAvailable] = useState(true);
  const [unavailableUntil, setUnavailableUntil] = useState('');
  const [backupUserId, setBackupUserId] = useState('');
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    Promise.all([approvalAvailability.get(), approvalAvailability.orgMembers()])
      .then(([status, { members: m }]) => {
        setAvailable(status.available);
        if (status.unavailableUntil) {
          // Format for datetime-local input (strip seconds + Z)
          setUnavailableUntil(status.unavailableUntil.slice(0, 16));
        }
        setBackupUserId(status.backupUser?.id ?? '');
        setMembers(m);
      })
      .catch(() => setError('Failed to load availability status'))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const until = !available && unavailableUntil ? new Date(unavailableUntil).toISOString() : null;
      await approvalAvailability.update({
        unavailableUntil: until,
        backupUserId: backupUserId || null,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>Loading…</div>;
  }

  return (
    <div style={{ maxWidth: 600 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0, color: 'var(--color-text)' }}>Approval availability</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.5 }}>
          Let your team know when you are unavailable to approve announcements and who should cover for you. Pending
          approvals will be routed to your backup automatically.
        </p>
      </div>

      {error && (
        <div
          style={{
            background: 'var(--color-error-light)',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 20,
            color: 'var(--color-error)',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {saved && (
        <div
          style={{
            background: 'var(--color-success-light)',
            border: '1px solid #BBF7D0',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 20,
            color: 'var(--color-success)',
            fontSize: 13,
          }}
        >
          Availability saved.
        </div>
      )}

      {/* Available / OOO toggle */}
      <div style={{ marginBottom: 28 }}>
        <label
          style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', display: 'block', marginBottom: 12 }}
        >
          Your status
        </label>
        <div style={{ display: 'flex', gap: 10 }}>
          {([true, false] as const).map((val) => (
            <button
              key={String(val)}
              onClick={() => setAvailable(val)}
              style={{
                padding: '8px 20px',
                borderRadius: 8,
                border: available === val ? '2px solid var(--color-brand)' : '1px solid var(--color-border)',
                background: available === val ? 'var(--color-brand-light)' : 'var(--color-surface)',
                color: available === val ? 'var(--color-brand)' : 'var(--color-text)',
                fontWeight: available === val ? 700 : 400,
                fontSize: 14,
                cursor: 'pointer',
                transition: 'border-color 120ms, background 120ms',
              }}
            >
              {val ? 'Available' : 'Out of office'}
            </button>
          ))}
        </div>
      </div>

      {!available && (
        <>
          {/* Return date */}
          <div style={{ marginBottom: 24 }}>
            <label
              style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', display: 'block', marginBottom: 6 }}
            >
              Available again from
            </label>
            <input
              type="datetime-local"
              value={unavailableUntil}
              onChange={(e) => setUnavailableUntil(e.target.value)}
              className="input"
              style={{ borderRadius: 8, padding: '8px 12px', fontSize: 14 }}
            />
            <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', marginTop: 4 }}>
              Approvals will route to your backup until this date and time.
            </p>
          </div>

          {/* Backup approver */}
          <div style={{ marginBottom: 28 }}>
            <label
              style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', display: 'block', marginBottom: 6 }}
            >
              Backup approver
            </label>
            {members.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--color-text-disabled)' }}>No other team members found.</p>
            ) : (
              <select
                value={backupUserId}
                onChange={(e) => setBackupUserId(e.target.value)}
                className="input"
                style={{ borderRadius: 8, padding: '8px 12px', fontSize: 14, background: 'var(--color-surface)' }}
              >
                <option value="">— no backup selected —</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.email}){m.orgRole ? ` · ${m.orgRole.replace('org_', '')}` : ''}
                  </option>
                ))}
              </select>
            )}
            <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', marginTop: 4 }}>
              This person will receive approval request emails while you are out.
            </p>
          </div>
        </>
      )}

      <button
        onClick={save}
        disabled={saving}
        className="btn btn-primary"
        style={{ padding: '10px 24px', fontSize: 14 }}
      >
        {saving ? 'Saving…' : 'Save changes'}
      </button>
    </div>
  );
}
