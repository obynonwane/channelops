'use client';

import { useState, useEffect } from 'react';
import { scheduledReports, type ScheduledReport } from '../../../../lib/api';
import { useSpace } from '../../../../contexts/SpaceContext';

type FormState = {
  name: string;
  frequency: 'weekly' | 'monthly';
  format: 'csv';
  recipientEmails: string[];
  spaceId: string;
  emailInput: string;
};

const emptyForm = (): FormState => ({
  name: '',
  frequency: 'weekly',
  format: 'csv',
  recipientEmails: [],
  spaceId: '',
  emailInput: '',
});

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function ScheduledReportsPage() {
  const { activeSpaceId } = useSpace();
  const [reports, setReports] = useState<ScheduledReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!activeSpaceId) return;
    scheduledReports
      .list(activeSpaceId)
      .then(({ reports: r }) => {
        setReports(r);
      })
      .catch(() => setError('Failed to load scheduled reports'))
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  function openNew() {
    setForm({ ...emptyForm(), spaceId: activeSpaceId ?? '' });
    setEditingId(null);
    setFormError('');
    setShowForm(true);
  }

  function openEdit(r: ScheduledReport) {
    setForm({
      name: r.name,
      frequency: r.frequency,
      format: 'csv',
      recipientEmails: r.recipientEmails ?? [],
      spaceId: r.spaceId ?? '',
      emailInput: '',
    });
    setEditingId(r.id);
    setFormError('');
    setShowForm(true);
  }

  function addEmail() {
    const email = form.emailInput.trim();
    if (!email || form.recipientEmails.includes(email)) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Invalid email address');
      return;
    }
    setForm((f) => ({ ...f, recipientEmails: [...f.recipientEmails, email], emailInput: '' }));
    setFormError('');
  }

  function removeEmail(email: string) {
    setForm((f) => ({ ...f, recipientEmails: f.recipientEmails.filter((e) => e !== email) }));
  }

  async function save() {
    if (!form.name.trim()) {
      setFormError('Name is required');
      return;
    }
    if (form.recipientEmails.length === 0) {
      setFormError('Add at least one recipient email');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editingId) {
        const { report } = await scheduledReports.update(editingId, {
          name: form.name,
          frequency: form.frequency,
          recipientEmails: form.recipientEmails,
        });
        setReports((rs) => rs.map((r) => (r.id === editingId ? report : r)));
      } else {
        const { report } = await scheduledReports.create({
          name: form.name,
          frequency: form.frequency,
          format: form.format,
          recipientEmails: form.recipientEmails,
          ...(form.spaceId ? { spaceId: form.spaceId } : {}),
        });
        setReports((rs) => [report, ...rs]);
      }
      setShowForm(false);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(r: ScheduledReport) {
    try {
      const { report } = await scheduledReports.update(r.id, { active: !r.active });
      setReports((rs) => rs.map((x) => (x.id === r.id ? report : x)));
    } catch {
      setError('Failed to update report');
    }
  }

  async function remove(id: string) {
    if (!confirm('Delete this scheduled report?')) return;
    try {
      await scheduledReports.delete(id);
      setReports((rs) => rs.filter((r) => r.id !== id));
    } catch {
      setError('Failed to delete report');
    }
  }

  if (loading) {
    return <div style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>Loading…</div>;
  }

  return (
    <div style={{ maxWidth: 700 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0, color: 'var(--color-text)' }}>Scheduled reports</h1>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.5 }}>
            Automatically email delivery reports to your team on a weekly or monthly schedule.
          </p>
        </div>
        <button
          onClick={openNew}
          style={{
            background: 'var(--color-accent)',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '8px 16px',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          + New report
        </button>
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

      {reports.length === 0 && !showForm && (
        <div
          style={{
            border: '1px dashed var(--color-border)',
            borderRadius: 12,
            padding: '48px 24px',
            textAlign: 'center',
            color: 'var(--color-text-secondary)',
            fontSize: 14,
          }}
        >
          <div style={{ fontSize: 32, marginBottom: 12 }}>📊</div>
          <div style={{ fontWeight: 600, color: 'var(--color-text)', marginBottom: 6 }}>No scheduled reports yet</div>
          <div>Create a report to automatically email delivery summaries to your team.</div>
        </div>
      )}

      {reports.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {reports.map((r) => (
            <div
              key={r.id}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 12,
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-text)', marginBottom: 4 }}>
                  {r.name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'flex', gap: 12 }}>
                  <span style={{ textTransform: 'capitalize' }}>{r.frequency}</span>
                  <span>·</span>
                  <span>{r.format.toUpperCase()}</span>
                  <span>·</span>
                  <span>
                    {r.recipientEmails.length} recipient{r.recipientEmails.length !== 1 ? 's' : ''}
                  </span>
                  <span>·</span>
                  <span>Next: {formatDate(r.nextSendAt)}</span>
                </div>
              </div>
              <button
                onClick={() => toggleActive(r)}
                style={{
                  background: r.active ? 'var(--color-success-light)' : 'var(--color-surface-2)',
                  color: r.active ? 'var(--color-success)' : 'var(--color-text-secondary)',
                  border: '1px solid',
                  borderColor: r.active ? 'var(--color-success)' : 'var(--color-border)',
                  borderRadius: 20,
                  padding: '4px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {r.active ? 'Active' : 'Paused'}
              </button>
              <button
                onClick={() => openEdit(r)}
                style={{
                  background: 'none',
                  border: '1px solid var(--color-border)',
                  borderRadius: 6,
                  padding: '6px 12px',
                  fontSize: 12,
                  cursor: 'pointer',
                  color: 'var(--color-text)',
                }}
              >
                Edit
              </button>
              <button
                onClick={() => remove(r.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--color-text-secondary)',
                  fontSize: 18,
                  padding: '0 4px',
                }}
                title="Delete"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Form modal */}
      {showForm && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              background: 'var(--color-surface)',
              borderRadius: 16,
              padding: 32,
              width: '100%',
              maxWidth: 480,
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
            }}
          >
            <h2 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>
              {editingId ? 'Edit report' : 'New scheduled report'}
            </h2>

            {formError && (
              <div
                style={{
                  background: 'var(--color-error-light)',
                  border: '1px solid #FECACA',
                  borderRadius: 8,
                  padding: '10px 14px',
                  marginBottom: 16,
                  color: 'var(--color-error)',
                  fontSize: 13,
                }}
              >
                {formError}
              </div>
            )}

            <label style={{ display: 'block', marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
                Report name
              </div>
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Weekly delivery summary"
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 8,
                  boxSizing: 'border-box',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-input)',
                  color: 'var(--color-text)',
                  fontSize: 14,
                }}
              />
            </label>

            <label style={{ display: 'block', marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
                Frequency
              </div>
              <select
                value={form.frequency}
                onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value as 'weekly' | 'monthly' }))}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-input)',
                  color: 'var(--color-text)',
                  fontSize: 14,
                }}
              >
                <option value="weekly">Weekly (every Monday)</option>
                <option value="monthly">Monthly (1st of month)</option>
              </select>
            </label>

            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
                Recipient emails
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <input
                  value={form.emailInput}
                  onChange={(e) => setForm((f) => ({ ...f, emailInput: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && addEmail()}
                  placeholder="email@example.com"
                  type="email"
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-input)',
                    color: 'var(--color-text)',
                    fontSize: 14,
                  }}
                />
                <button
                  onClick={addEmail}
                  style={{
                    background: 'var(--color-surface-2)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 8,
                    padding: '9px 14px',
                    fontSize: 13,
                    cursor: 'pointer',
                    color: 'var(--color-text)',
                  }}
                >
                  Add
                </button>
              </div>
              {form.recipientEmails.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {form.recipientEmails.map((email) => (
                    <span
                      key={email}
                      style={{
                        background: 'var(--color-surface-2)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 20,
                        padding: '3px 10px',
                        fontSize: 12,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {email}
                      <button
                        onClick={() => removeEmail(email)}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                          color: 'var(--color-text-secondary)',
                          fontSize: 14,
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 24 }}>
              <button
                onClick={() => setShowForm(false)}
                style={{
                  background: 'none',
                  border: '1px solid var(--color-border)',
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontSize: 13,
                  cursor: 'pointer',
                  color: 'var(--color-text)',
                }}
              >
                Cancel
              </button>
              <button
                onClick={save}
                disabled={saving}
                style={{
                  background: 'var(--color-accent)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: saving ? 'not-allowed' : 'pointer',
                  opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
