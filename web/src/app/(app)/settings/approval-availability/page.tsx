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
    return (
      <div style={{ padding: '2rem', color: '#666', fontSize: 14 }}>Loading…</div>
    );
  }

  return (
    <div style={{ maxWidth: 600, padding: '2rem' }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8, color: '#0F0E0C' }}>
        Approval availability
      </h1>
      <p style={{ fontSize: 14, color: '#666', marginBottom: 28, lineHeight: 1.5 }}>
        Let your team know when you are unavailable to approve announcements and who should cover
        for you. Pending approvals will be routed to your backup automatically.
      </p>

      {error && (
        <div style={{
          background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8,
          padding: '10px 14px', marginBottom: 20, color: '#991B1B', fontSize: 14,
        }}>
          {error}
        </div>
      )}

      {saved && (
        <div style={{
          background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 8,
          padding: '10px 14px', marginBottom: 20, color: '#166534', fontSize: 14,
        }}>
          Availability saved.
        </div>
      )}

      {/* Available / OOO toggle */}
      <div style={{ marginBottom: 28 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 12 }}>
          Your status
        </label>
        <div style={{ display: 'flex', gap: 12 }}>
          {([true, false] as const).map(val => (
            <button
              key={String(val)}
              onClick={() => setAvailable(val)}
              style={{
                padding: '8px 20px',
                borderRadius: 8,
                border: available === val ? '2px solid #C84000' : '1px solid #D1D5DB',
                background: available === val ? '#FFF7F5' : '#fff',
                color: available === val ? '#C84000' : '#374151',
                fontWeight: available === val ? 700 : 400,
                fontSize: 14,
                cursor: 'pointer',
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
            <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 6 }}>
              Available again from
            </label>
            <input
              type="datetime-local"
              value={unavailableUntil}
              onChange={e => setUnavailableUntil(e.target.value)}
              style={{
                border: '1px solid #D1D5DB', borderRadius: 8, padding: '8px 12px',
                fontSize: 14, width: '100%', outline: 'none', boxSizing: 'border-box',
              }}
            />
            <p style={{ fontSize: 12, color: '#9CA3AF', marginTop: 4 }}>
              Approvals will route to your backup until this date and time.
            </p>
          </div>

          {/* Backup approver */}
          <div style={{ marginBottom: 28 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 6 }}>
              Backup approver
            </label>
            {members.length === 0 ? (
              <p style={{ fontSize: 13, color: '#9CA3AF' }}>No other team members found.</p>
            ) : (
              <select
                value={backupUserId}
                onChange={e => setBackupUserId(e.target.value)}
                style={{
                  border: '1px solid #D1D5DB', borderRadius: 8, padding: '8px 12px',
                  fontSize: 14, width: '100%', background: '#fff', outline: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <option value="">— no backup selected —</option>
                {members.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.email}){m.orgRole ? ` · ${m.orgRole.replace('org_', '')}` : ''}
                  </option>
                ))}
              </select>
            )}
            <p style={{ fontSize: 12, color: '#9CA3AF', marginTop: 4 }}>
              This person will receive approval request emails while you are out.
            </p>
          </div>
        </>
      )}

      <button
        onClick={save}
        disabled={saving}
        style={{
          background: '#C84000', color: '#fff', border: 'none',
          borderRadius: 8, padding: '10px 24px', fontSize: 14,
          fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer',
          opacity: saving ? 0.7 : 1,
        }}
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}
