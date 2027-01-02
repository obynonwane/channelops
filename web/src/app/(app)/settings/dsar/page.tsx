'use client';

import { useState, useEffect } from 'react';

interface DsarRequest {
  id: string;
  subjectEmail: string;
  requestType: 'export' | 'delete';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: string;
  completedAt?: string;
  downloadUrl?: string;
  expiresAt?: string;
}

export default function DsarPage() {
  const [requests, setRequests] = useState<DsarRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'export' | 'delete'>('export');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const api = process.env.NEXT_PUBLIC_API_URL ?? '';

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`${api}/api/dsar`, { credentials: 'include' });
      if (res.ok) {
        const json = (await res.json()) as { data: DsarRequest[] };
        setRequests(json.data);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'export' ? '/api/dsar/export' : '/api/dsar/delete';
      const body: Record<string, string> = { subjectEmail: email };
      if (mode === 'delete') body['reason'] = reason;
      const res = await fetch(`${api}${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Request failed');
      } else {
        setSuccess(mode === 'export' ? 'Export request submitted. Reload to download.' : 'Deletion completed.');
        setEmail('');
        setReason('');
        await load();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const statusColor = (s: string) => {
    if (s === 'completed') return '#16a34a';
    if (s === 'failed') return '#dc2626';
    return '#d97706';
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Data Subject Access Requests</h1>
      <p style={{ color: '#6b7280', marginBottom: 32 }}>
        Submit GDPR / CCPA data export or deletion requests for individual subjects. Exports collect all data held for
        that email address; deletions anonymize it.
      </p>

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24, marginBottom: 32 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>New request</h2>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {(['export', 'delete'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                style={{
                  padding: '6px 16px',
                  borderRadius: 6,
                  border: mode === m ? '2px solid var(--color-brand)' : '1px solid #e5e7eb',
                  background: mode === m ? '#fff5f0' : '#fff',
                  color: mode === m ? 'var(--color-brand)' : '#374151',
                  fontWeight: mode === m ? 600 : 400,
                  cursor: 'pointer',
                }}
              >
                {m === 'export' ? 'Export data' : 'Delete / anonymize'}
              </button>
            ))}
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Subject email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="subject@example.com"
              style={{ width: '100%', padding: '8px 12px', border: '1px solid #e5e7eb', borderRadius: 6, fontSize: 14 }}
            />
          </div>
          {mode === 'delete' && (
            <div>
              <label style={{ display: 'block', fontSize: 14, fontWeight: 500, marginBottom: 4 }}>
                Reason for deletion
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Subject exercised right to erasure"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #e5e7eb',
                  borderRadius: 6,
                  fontSize: 14,
                }}
              />
            </div>
          )}
          {error && <p style={{ color: '#dc2626', fontSize: 14 }}>{error}</p>}
          {success && <p style={{ color: '#16a34a', fontSize: 14 }}>{success}</p>}
          <button
            type="submit"
            disabled={submitting}
            style={{
              alignSelf: 'flex-start',
              padding: '8px 20px',
              background: mode === 'delete' ? '#dc2626' : 'var(--color-brand)',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontWeight: 600,
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.6 : 1,
            }}
          >
            {submitting ? 'Processing…' : mode === 'export' ? 'Export data' : 'Delete data'}
          </button>
        </form>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>Request history</h2>
        {loading ? (
          <p style={{ color: '#9ca3af', fontSize: 14 }}>Loading…</p>
        ) : requests.length === 0 ? (
          <p style={{ color: '#9ca3af', fontSize: 14 }}>No requests yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #f3f4f6', textAlign: 'left' }}>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Subject</th>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Type</th>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Status</th>
                <th style={{ paddingBottom: 8, fontWeight: 600, color: '#6b7280' }}>Date</th>
                <th style={{ paddingBottom: 8 }}></th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id} style={{ borderBottom: '1px solid #f9fafb' }}>
                  <td style={{ padding: '10px 0', fontFamily: 'monospace' }}>{r.subjectEmail}</td>
                  <td style={{ padding: '10px 0', textTransform: 'capitalize' }}>{r.requestType}</td>
                  <td style={{ padding: '10px 0' }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        background: statusColor(r.status) + '20',
                        color: statusColor(r.status),
                        fontWeight: 500,
                        fontSize: 12,
                      }}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td style={{ padding: '10px 0', color: '#6b7280' }}>{new Date(r.createdAt).toLocaleDateString()}</td>
                  <td style={{ padding: '10px 0' }}>
                    {r.status === 'completed' && r.requestType === 'export' && r.downloadUrl && (
                      <a
                        href={`${api}/api/dsar/${r.id}/download`}
                        style={{ color: 'var(--color-brand)', fontSize: 13, textDecoration: 'none' }}
                      >
                        Download
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
