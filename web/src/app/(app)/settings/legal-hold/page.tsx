'use client';

import { useState, useEffect } from 'react';

interface LegalHold {
  id: string;
  name: string;
  description?: string;
  holdFrom?: string;
  holdTo?: string;
  active: boolean;
  recordCount: number;
  createdAt: string;
  releasedAt?: string;
}

export default function LegalHoldPage() {
  const [holds, setHolds] = useState<LegalHold[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [holdFrom, setHoldFrom] = useState('');
  const [holdTo, setHoldTo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const api = process.env.NEXT_PUBLIC_API_URL ?? '';

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`${api}/api/legal-holds`, { credentials: 'include' });
      if (res.ok) {
        const json = (await res.json()) as { data: LegalHold[] };
        setHolds(json.data);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`${api}/api/legal-holds`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: description || undefined,
          holdFrom: holdFrom || undefined,
          holdTo: holdTo || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to create hold');
      } else {
        setShowForm(false);
        setName('');
        setDescription('');
        setHoldFrom('');
        setHoldTo('');
        await load();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function release(id: string) {
    if (!confirm('Release this legal hold? Records will become eligible for deletion again.')) return;
    const res = await fetch(`${api}/api/legal-holds/${id}`, { method: 'DELETE', credentials: 'include' });
    if (res.ok) await load();
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Legal Holds</h1>
          <p style={{ color: '#6b7280' }}>
            Preserve records during litigation or regulatory investigations. Held records cannot be deleted until the
            hold is released.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          style={{
            padding: '8px 16px',
            background: '#C84000',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          + New hold
        </button>
      </div>

      {showForm && (
        <div
          style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24, marginBottom: 24 }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>Create legal hold</h2>
          <form onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Case #2024-001 — Acme dispute"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #e5e7eb',
                  borderRadius: 6,
                  fontSize: 14,
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Optional: reason, case reference, etc."
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #e5e7eb',
                  borderRadius: 6,
                  fontSize: 14,
                  resize: 'vertical',
                }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Hold from</label>
                <input
                  type="datetime-local"
                  value={holdFrom}
                  onChange={(e) => setHoldFrom(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #e5e7eb',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Hold to</label>
                <input
                  type="datetime-local"
                  value={holdTo}
                  onChange={(e) => setHoldTo(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #e5e7eb',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                />
              </div>
            </div>
            {error && <p style={{ color: '#dc2626', fontSize: 14 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: '8px 20px',
                  background: '#C84000',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.6 : 1,
                }}
              >
                {submitting ? 'Creating…' : 'Create hold'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                style={{
                  padding: '8px 16px',
                  background: '#f3f4f6',
                  border: 'none',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24 }}>
        {loading ? (
          <p style={{ color: '#9ca3af', fontSize: 14 }}>Loading…</p>
        ) : holds.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <p style={{ fontSize: 32, marginBottom: 12 }}>🔒</p>
            <p style={{ color: '#6b7280' }}>No legal holds. Create one when litigation requires record preservation.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {holds.map((h) => (
              <div
                key={h.id}
                style={{
                  padding: 16,
                  border: '1px solid #e5e7eb',
                  borderRadius: 8,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  opacity: h.active ? 1 : 0.5,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>{h.name}</span>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        background: h.active ? '#dcfce7' : '#f3f4f6',
                        color: h.active ? '#16a34a' : '#6b7280',
                        fontSize: 12,
                        fontWeight: 500,
                      }}
                    >
                      {h.active ? 'Active' : 'Released'}
                    </span>
                  </div>
                  {h.description && <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 4 }}>{h.description}</p>}
                  <p style={{ fontSize: 12, color: '#9ca3af' }}>
                    {h.recordCount} items · Created {new Date(h.createdAt).toLocaleDateString()}
                    {h.releasedAt && ` · Released ${new Date(h.releasedAt).toLocaleDateString()}`}
                  </p>
                </div>
                {h.active && (
                  <button
                    onClick={() => release(h.id)}
                    style={{
                      padding: '6px 14px',
                      background: '#fff',
                      border: '1px solid #dc2626',
                      color: '#dc2626',
                      borderRadius: 6,
                      fontSize: 13,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    Release
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
