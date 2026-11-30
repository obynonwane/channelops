'use client';

import { useEffect, useState } from 'react';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type ArchiveSettings = {
  enabled: boolean;
  retentionYears: number;
  s3Bucket: string | null;
  s3Prefix: string | null;
};

type ArchiveEntry = {
  id: string;
  announcementId: string;
  archivedAt: string;
  tamperHash: string;
};

export default function ArchiveSettingsPage() {
  const [settings, setSettings] = useState<ArchiveSettings | null>(null);
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [planBlocked, setPlanBlocked] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([
      fetch(`${BASE}/api/archive/settings`, { credentials: 'include' }).then((r) => {
        if (r.status === 403) {
          setPlanBlocked(true);
          return null;
        }
        if (!r.ok) throw new Error('Failed to load');
        return r.json() as Promise<ArchiveSettings>;
      }),
      fetch(`${BASE}/api/archive?limit=10`, { credentials: 'include' })
        .then((r) => (r.ok ? (r.json() as Promise<{ archive: ArchiveEntry[] }>) : { archive: [] }))
        .then((d) => d.archive)
        .catch(() => [] as ArchiveEntry[]),
    ])
      .then(([s, e]) => {
        if (s) setSettings(s);
        setEntries(e ?? []);
      })
      .catch(() => setError('Failed to load archive settings.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    if (!settings) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch(`${BASE}/api/archive/settings`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: settings.enabled,
          retentionYears: settings.retentionYears,
          s3Bucket: settings.s3Bucket || null,
          s3Prefix: settings.s3Prefix || null,
        }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        throw new Error(d.error ?? 'Save failed');
      }
      setSuccess('Archive settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 11px',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    fontSize: 13,
    background: '#fff',
    color: 'var(--color-text)',
    outline: 'none',
    fontFamily: 'inherit',
  };

  return (
    <div style={{ maxWidth: 680 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>Message Archive</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Retain every outbound announcement as a tamper-evident archive. Available on Scale and Enterprise plans.
        </p>
      </div>

      {loading && <div className="skeleton" style={{ width: '100%', height: 120, borderRadius: 8 }} />}

      {!loading && planBlocked && (
        <div
          style={{
            border: '1px solid var(--color-border)',
            borderRadius: 10,
            padding: 24,
            background: 'var(--color-surface)',
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Scale or Enterprise required</p>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 20 }}>
            Message archive is a compliance feature available on Scale and Enterprise plans.
          </p>
          <a
            href="/settings/billing"
            style={{
              display: 'inline-block',
              padding: '9px 20px',
              borderRadius: 7,
              background: 'var(--color-brand)',
              color: '#fff',
              fontSize: 13,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            View plans →
          </a>
        </div>
      )}

      {!loading && !planBlocked && settings && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Enable toggle */}
          <div className="card" style={{ padding: 20 }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings((s) => (s ? { ...s, enabled: e.target.checked } : s))}
                style={{ width: 16, height: 16, marginTop: 2, cursor: 'pointer' }}
              />
              <div>
                <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 4px' }}>Enable message archive</p>
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                  Every sent announcement will be archived with a SHA-256 tamper-detection hash. Archives are stored in
                  your Cloudflare R2 bucket by default, or your own S3-compatible bucket.
                </p>
              </div>
            </label>
          </div>

          {/* Retention */}
          <div className="card" style={{ padding: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 500, display: 'block', marginBottom: 8 }}>Retention period</label>
            <select
              value={settings.retentionYears}
              onChange={(e) => setSettings((s) => (s ? { ...s, retentionYears: parseInt(e.target.value, 10) } : s))}
              style={{ ...inputStyle, width: 'auto' }}
            >
              {[1, 3, 5, 7, 10].map((y) => (
                <option key={y} value={y}>
                  {y} {y === 1 ? 'year' : 'years'}
                </option>
              ))}
            </select>
            <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 6 }}>
              Archives older than this are automatically deleted.
            </p>
          </div>

          {/* Custom S3 (optional) */}
          <div className="card" style={{ padding: 20 }}>
            <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Custom S3 storage (optional)</p>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
              Leave blank to use ChannelOps managed storage (Cloudflare R2). Set a bucket name to archive to your own
              S3-compatible bucket.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  S3 bucket name
                </label>
                <input
                  type="text"
                  value={settings.s3Bucket ?? ''}
                  onChange={(e) => setSettings((s) => (s ? { ...s, s3Bucket: e.target.value || null } : s))}
                  style={inputStyle}
                  placeholder="my-compliance-bucket"
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  Key prefix (optional)
                </label>
                <input
                  type="text"
                  value={settings.s3Prefix ?? ''}
                  onChange={(e) => setSettings((s) => (s ? { ...s, s3Prefix: e.target.value || null } : s))}
                  style={inputStyle}
                  placeholder="channelops/archive/"
                />
              </div>
            </div>
          </div>

          {error && (
            <div
              style={{
                padding: '10px 12px',
                background: 'var(--color-error-light)',
                border: '1px solid #FECACA',
                borderRadius: 4,
                fontSize: 13,
                color: 'var(--color-error)',
              }}
            >
              {error}
            </div>
          )}
          {success && (
            <div
              style={{
                padding: '10px 12px',
                background: 'var(--color-success-light)',
                border: '1px solid #A7F3D0',
                borderRadius: 4,
                fontSize: 13,
                color: 'var(--color-success)',
              }}
            >
              {success}
            </div>
          )}

          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="btn btn-primary"
            style={{ alignSelf: 'flex-start' }}
          >
            {saving ? 'Saving…' : 'Save settings'}
          </button>

          {/* Recent archive entries */}
          {entries.length > 0 && (
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Recent archives</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {entries.map((e) => (
                  <div
                    key={e.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 14px',
                      border: '1px solid var(--color-border)',
                      borderRadius: 8,
                      background: 'var(--color-surface)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontFamily: 'monospace',
                        color: 'var(--color-text-secondary)',
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      {e.announcementId.slice(0, 8)}…
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                      {new Date(e.archivedAt).toLocaleString()}
                    </span>
                    <span
                      title={`SHA-256: ${e.tamperHash}`}
                      style={{
                        fontSize: 10,
                        fontFamily: 'monospace',
                        padding: '2px 8px',
                        background: 'rgba(5,150,105,0.08)',
                        border: '1px solid rgba(5,150,105,0.2)',
                        borderRadius: 4,
                        color: '#059669',
                      }}
                    >
                      ✓ tamper-evident
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
