'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { channels as api, spaces as spacesApi, csvImport, smsRegistration, type Channel, type ImportResult, type SmsRegistration } from '../../../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../lib/platform';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';

type ImportType = 'email-channels' | 'sms-channels';

type ContactRow = { email: string; name: string; partnerName: string };

function AddEmailContactsModal({
  spaceId,
  onClose,
  onDone,
}: {
  spaceId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<ContactRow[]>([{ email: '', name: '', partnerName: '' }]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);
  const [error, setError] = useState('');

  function addRow() {
    setRows(prev => [...prev, { email: '', name: '', partnerName: '' }]);
  }

  function removeRow(idx: number) {
    setRows(prev => prev.filter((_, i) => i !== idx));
  }

  function updateRow(idx: number, field: keyof ContactRow, value: string) {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, [field]: value } : r));
  }

  async function handleSubmit() {
    if (!spaceId) { setError('No space found. Create a space first.'); return; }
    const valid = rows.filter(r => r.email.trim() && r.email.includes('@'));
    if (valid.length === 0) { setError('Add at least one valid email address.'); return; }
    setSubmitting(true);
    setError('');
    try {
      const contacts = valid.map(r => ({
        email: r.email.trim(),
        ...(r.name.trim() ? { name: r.name.trim() } : {}),
        ...(r.partnerName.trim() ? { partnerName: r.partnerName.trim() } : {}),
      }));
      const res = await csvImport.addEmailContacts(spaceId, contacts);
      setResult(res);
      if (res.imported > 0) onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add contacts.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '6px 10px', borderRadius: 6, fontSize: 13,
    border: '1px solid var(--color-border)', background: 'var(--color-surface)',
    color: 'var(--color-text)', boxSizing: 'border-box',
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ width: '100%', maxWidth: 680, borderRadius: 12, background: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '28px 28px 24px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Add email contacts</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 18 }}>×</button>
        </div>

        {!result ? (
          <>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {/* Column headers */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 28px', gap: 8, marginBottom: 8 }}>
                {['Email *', 'Display name', 'Partner / company', ''].map((h, i) => (
                  <span key={i} style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{h}</span>
                ))}
              </div>

              {/* Data rows */}
              {rows.map((row, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 28px', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                  <input
                    type="email"
                    placeholder="jane@acme.com"
                    value={row.email}
                    onChange={e => updateRow(idx, 'email', e.target.value)}
                    style={inputStyle}
                    autoFocus={idx === rows.length - 1 && idx > 0}
                  />
                  <input
                    type="text"
                    placeholder="Jane Doe"
                    value={row.name}
                    onChange={e => updateRow(idx, 'name', e.target.value)}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Acme Corp"
                    value={row.partnerName}
                    onChange={e => updateRow(idx, 'partnerName', e.target.value)}
                    style={inputStyle}
                  />
                  <button
                    onClick={() => removeRow(idx)}
                    disabled={rows.length === 1}
                    style={{ background: 'none', border: 'none', color: rows.length === 1 ? 'var(--color-text-disabled)' : 'var(--color-text-secondary)', cursor: rows.length === 1 ? 'default' : 'pointer', fontSize: 16, lineHeight: 1, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    title="Remove row"
                  >
                    ×
                  </button>
                </div>
              ))}

              <button
                onClick={addRow}
                style={{ marginTop: 4, background: 'none', border: '1px dashed var(--color-border)', borderRadius: 7, padding: '6px 14px', fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer', width: '100%' }}
              >
                + Add row
              </button>
            </div>

            {error && <p style={{ fontSize: 13, color: '#f87171', margin: '12px 0 0' }}>{error}</p>}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', marginTop: 20, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {rows.filter(r => r.email.trim() && r.email.includes('@')).length} valid contact{rows.filter(r => r.email.trim() && r.email.includes('@')).length !== 1 ? 's' : ''} ready
              </span>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={onClose} style={{ padding: '8px 16px', borderRadius: 7, fontSize: 13, background: 'none', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                  Cancel
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  style={{ padding: '8px 18px', borderRadius: 7, fontSize: 13, fontWeight: 600, background: '#C84000', border: 'none', color: '#fff', cursor: 'pointer', opacity: submitting ? 0.6 : 1 }}
                >
                  {submitting ? 'Adding…' : 'Add contacts'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '14px 16px', marginBottom: 16 }}>
              <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>
                {result.imported} contact{result.imported !== 1 ? 's' : ''} added
              </p>
              {result.skipped > 0 && <p style={{ margin: '0 0 4px', fontSize: 13, color: 'var(--color-text-secondary)' }}>{result.skipped} skipped</p>}
              {result.errors.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: 16, fontSize: 12, color: '#f87171' }}>
                  {result.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}
                  {result.errors.length > 5 && <li>…and {result.errors.length - 5} more</li>}
                </ul>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={{ padding: '8px 18px', borderRadius: 7, fontSize: 13, fontWeight: 600, background: '#C84000', border: 'none', color: '#fff', cursor: 'pointer' }}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ImportChannelsModal({
  spaceId,
  onClose,
  onDone,
}: {
  spaceId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [importType, setImportType] = useState<ImportType>('email-channels');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  async function handleImport() {
    if (!file) { setError('Choose a CSV file first.'); return; }
    if (!spaceId) { setError('No space found. Create a space first.'); return; }
    setUploading(true);
    setError('');
    try {
      const res = importType === 'email-channels'
        ? await csvImport.emailChannels(spaceId, file)
        : await csvImport.smsChannels(spaceId, file);
      setResult(res);
      if (res.imported > 0) onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  const columns = importType === 'email-channels'
    ? 'name, email, partner_name'
    : 'name, phone_number, partner_name';

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ width: '100%', maxWidth: 480, borderRadius: 12, background: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '28px 28px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Import channels from CSV</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 18 }}>×</button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {(['email-channels', 'sms-channels'] as ImportType[]).map(t => (
            <button
              key={t}
              onClick={() => { setImportType(t); setFile(null); setResult(null); setError(''); }}
              style={{
                padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 500, cursor: 'pointer', border: '1px solid',
                borderColor: importType === t ? '#C84000' : 'var(--color-border)',
                background: importType === t ? 'rgba(200,64,0,0.08)' : 'none',
                color: importType === t ? '#C84000' : 'var(--color-text-secondary)',
              }}
            >
              {t === 'email-channels' ? 'Email' : 'SMS'}
            </button>
          ))}
        </div>

        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 12px', lineHeight: 1.5 }}>
          Upload a CSV with columns: <code style={{ background: 'var(--color-surface-subtle)', padding: '1px 5px', borderRadius: 4, fontSize: 12 }}>{columns}</code>
        </p>

        <a
          href={csvImport.templateUrl(importType)}
          download
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#C84000', textDecoration: 'none', marginBottom: 16 }}
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 2v8M5 7l3 3 3-3"/><path d="M2 14h12"/></svg>
          Download template
        </a>

        {!result ? (
          <>
            <div
              style={{ border: '2px dashed var(--color-border)', borderRadius: 8, padding: '28px 16px', textAlign: 'center', marginBottom: 16, cursor: 'pointer' }}
              onClick={() => document.getElementById('csv-channel-file')?.click()}
            >
              <input
                id="csv-channel-file"
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={e => { const f = e.target.files?.[0]; if (f) setFile(f); }}
              />
              {file
                ? <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{file.name}</span>
                : <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Click to choose a CSV file</span>
              }
            </div>

            {error && <p style={{ fontSize: 13, color: '#f87171', margin: '0 0 12px' }}>{error}</p>}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={{ padding: '8px 16px', borderRadius: 7, fontSize: 13, background: 'none', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                Cancel
              </button>
              <button
                onClick={handleImport}
                disabled={uploading || !file}
                style={{ padding: '8px 18px', borderRadius: 7, fontSize: 13, fontWeight: 600, background: '#C84000', border: 'none', color: '#fff', cursor: 'pointer', opacity: (uploading || !file) ? 0.6 : 1 }}
              >
                {uploading ? 'Importing…' : 'Import'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '14px 16px', marginBottom: 16 }}>
              <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>
                {result.imported} channel{result.imported !== 1 ? 's' : ''} imported
              </p>
              {result.skipped > 0 && <p style={{ margin: '0 0 4px', fontSize: 13, color: 'var(--color-text-secondary)' }}>{result.skipped} skipped</p>}
              {result.errors.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: 16, fontSize: 12, color: '#f87171' }}>
                  {result.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}
                  {result.errors.length > 5 && <li>…and {result.errors.length - 5} more</li>}
                </ul>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={{ padding: '8px 18px', borderRadius: 7, fontSize: 13, fontWeight: 600, background: '#C84000', border: 'none', color: '#fff', cursor: 'pointer' }}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Kit = { platform: string; channelName: string; subject: string; body: string; deeplink?: string };

function KitModal({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`${BASE}/api/channels/${channelId}/onboarding-kit`, { credentials: 'include' })
      .then(r => r.json() as Promise<Kit>)
      .then(setKit)
      .catch(() => {});
  }, [channelId]);

  function copy() {
    if (!kit) return;
    navigator.clipboard.writeText(`Subject: ${kit.subject}\n\n${kit.body}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div style={{ background: 'var(--color-surface)', borderRadius: 12, padding: 28, maxWidth: 520, width: '100%', maxHeight: '80vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>Partner onboarding kit</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', fontSize: 18 }}>✕</button>
        </div>
        {!kit ? <p style={{ color: 'var(--color-text-secondary)' }}>Loading…</p> : (
          <>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Subject</p>
            <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)', marginBottom: 16 }}>{kit.subject}</p>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Message</p>
            <pre style={{ fontSize: 13, color: 'var(--color-text)', background: 'var(--color-surface-subtle)', borderRadius: 8, padding: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginBottom: 16 }}>{kit.body}</pre>
            {kit.deeplink && (
              <p style={{ fontSize: 13, marginBottom: 16 }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Deeplink: </span>
                <a href={kit.deeplink} target="_blank" rel="noreferrer" style={{ color: 'var(--color-brand)' }}>{kit.deeplink}</a>
              </p>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={copy} className="btn btn-secondary" style={{ flex: 1 }}>
                {copied ? '✓ Copied' : 'Copy to clipboard'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const TH: React.CSSProperties = {
  padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 500,
  color: 'var(--color-text-secondary)', textTransform: 'uppercase',
  letterSpacing: '0.05em', background: 'var(--color-surface-subtle)',
};

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <tr key={i} className="table-row">
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: '50%', height: 13 }} /></td>
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: 60, height: 13 }} /></td>
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: 44, height: 20, borderRadius: 4 }} /></td>
        </tr>
      ))}
    </>
  );
}

function SmsBadge({ reg }: { reg: SmsRegistration | null }) {
  if (!reg) return null;
  const { brandStatus, campaignStatus } = reg;
  if (campaignStatus === 'approved') {
    return (
      <Link href="/settings/sms-registration" style={{ textDecoration: 'none' }}>
        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: '#dcfce7', color: '#166534', whiteSpace: 'nowrap' }}>🟢 Registered</span>
      </Link>
    );
  }
  if (brandStatus === 'pending' || campaignStatus === 'pending') {
    return (
      <Link href="/settings/sms-registration" style={{ textDecoration: 'none' }}>
        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: '#fef3c7', color: '#92400e', whiteSpace: 'nowrap' }}>🟡 Pending</span>
      </Link>
    );
  }
  return (
    <Link href="/settings/sms-registration" style={{ textDecoration: 'none' }}>
      <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: '#fee2e2', color: '#991b1b', whiteSpace: 'nowrap' }}>🔴 Action needed</span>
    </Link>
  );
}

type ClassificationStat = { channelId: string; platform: string; total: number; correct: number; accuracy: number };
type EffectivenessScore = { channelId: string; score: number };

export default function ChannelsPage() {
  const [rows, setRows] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [kitChannelId, setKitChannelId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showAddContacts, setShowAddContacts] = useState(false);
  const [defaultSpaceId, setDefaultSpaceId] = useState<string | null>(null);
  const [smsReg, setSmsReg] = useState<SmsRegistration | null>(null);
  const [activeTab, setActiveTab] = useState<'channels' | 'activity'>('channels');
  const [classStats, setClassStats] = useState<ClassificationStat[]>([]);
  const [effectScores, setEffectScores] = useState<Record<string, number>>({});
  const hasSms = rows.some(ch => ch.platform === 'sms');

  useEffect(() => {
    api.list()
      .then(r => {
        setRows(r.channels);
        // fetch effectiveness scores for all channels
        r.channels.forEach(ch => {
          fetch(`${BASE}/api/channels/${ch.id}/effectiveness`, { credentials: 'include' })
            .then(res => res.json() as Promise<{ score: number }>)
            .then(d => setEffectScores(prev => ({ ...prev, [ch.id]: d.score })))
            .catch(() => {});
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    spacesApi.list()
      .then(r => { if (r.spaces[0]) setDefaultSpaceId(r.spaces[0].id); })
      .catch(() => {});
    smsRegistration.get().then(setSmsReg).catch(() => {});
    fetch(`${BASE}/api/analytics/classification`, { credentials: 'include' })
      .then(r => r.json() as Promise<{ stats: ClassificationStat[] }>)
      .then(d => setClassStats(d.stats ?? []))
      .catch(() => {});
  }, []);

  return (
    <div style={{ padding: 32, maxWidth: 960 }}>
      {kitChannelId && <KitModal channelId={kitChannelId} onClose={() => setKitChannelId(null)} />}
      {showImport && (
        <ImportChannelsModal
          spaceId={defaultSpaceId}
          onClose={() => setShowImport(false)}
          onDone={() => {
            api.list().then(r => setRows(r.channels)).catch(() => {});
            setShowImport(false);
          }}
        />
      )}
      {showAddContacts && (
        <AddEmailContactsModal
          spaceId={defaultSpaceId}
          onClose={() => setShowAddContacts(false)}
          onDone={() => {
            api.list().then(r => setRows(r.channels)).catch(() => {});
          }}
        />
      )}
      <PageHeader
        title="Channels"
        description="All connected channels across your workspace."
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setShowImport(true)}
              style={{ padding: '8px 14px', borderRadius: 7, fontSize: 13, fontWeight: 500, background: 'none', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
            >
              Import CSV
            </button>
            <button
              onClick={() => setShowAddContacts(true)}
              style={{ padding: '8px 14px', borderRadius: 7, fontSize: 13, fontWeight: 500, background: 'none', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
            >
              Add email contacts
            </button>
            <Link href="/settings/integrations" className="btn btn-secondary">Add channel</Link>
          </div>
        }
      />

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--color-border)', marginBottom: 20 }}>
        {(['channels', 'activity'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '8px 18px',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab ? '2px solid #C84000' : '2px solid transparent',
              color: activeTab === tab ? '#C84000' : 'var(--color-text-secondary)',
              fontWeight: activeTab === tab ? 600 : 400,
              fontSize: 13,
              cursor: 'pointer',
              marginBottom: -1,
              textTransform: 'capitalize',
            }}
          >
            {tab === 'activity' ? 'Activity' : 'Channels'}
          </button>
        ))}
      </div>

      {activeTab === 'activity' && (
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--color-border)' }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>AI classification accuracy</p>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>How accurately the AI is categorising partner responses per channel.</p>
          </div>
          {classStats.length === 0 ? (
            <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
              No monitored messages yet. Classification data appears once partners reply.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                  {['Platform', 'Messages reviewed', 'Correctly classified', 'Accuracy'].map(h => (
                    <th key={h} style={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {classStats.map((s, i) => (
                  <tr key={i} className="table-row">
                    <td style={{ padding: '0 16px', fontSize: 13, fontWeight: 500 }}>{PLATFORM_LABELS[s.platform] ?? s.platform}</td>
                    <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>{s.total}</td>
                    <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>{s.correct}</td>
                    <td style={{ padding: '0 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ flex: 1, maxWidth: 80, height: 6, borderRadius: 3, background: 'var(--color-border)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${s.accuracy}%`, background: s.accuracy >= 80 ? '#16a34a' : s.accuracy >= 60 ? '#d97706' : '#dc2626', borderRadius: 3 }} />
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 600, color: s.accuracy >= 80 ? '#16a34a' : s.accuracy >= 60 ? '#d97706' : '#dc2626', minWidth: 36 }}>
                          {s.accuracy}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'channels' && hasSms && smsReg && smsReg.campaignStatus !== 'approved' && (
        <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 10, padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, color: '#92400e' }}>
            ⚠️ SMS channels require <strong>10DLC registration</strong> to deliver messages to US numbers at full throughput.
          </span>
          <Link href="/settings/sms-registration" style={{ fontSize: 12, fontWeight: 600, color: '#92400e', textDecoration: 'none', whiteSpace: 'nowrap', marginLeft: 16 }}>
            Register now →
          </Link>
        </div>
      )}
      {activeTab === 'channels' && <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && rows.length === 0 ? (
          <EmptyState
            icon={
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="var(--color-text-disabled)" strokeWidth="1.5">
                <circle cx="6" cy="16" r="3" />
                <circle cx="26" cy="8" r="3" />
                <circle cx="26" cy="24" r="3" />
                <path d="M9 16L23 9M9 16L23 23" strokeLinecap="round" />
              </svg>
            }
            message="No channels connected yet."
            action={<Link href="/settings/integrations" className="btn btn-primary">Add your first channel</Link>}
          />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                {['Channel', 'Platform', 'Type', 'Score', ''].map(h => <th key={h} style={TH}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {loading ? <SkeletonRows /> : rows.map(ch => (
                <tr key={ch.id} className="table-row">
                  <td style={{ padding: '0 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: PLATFORM_COLORS[ch.platform] ?? '#94A3B8', flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{ch.name}</span>
                    </div>
                  </td>
                  <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    {PLATFORM_LABELS[ch.platform] ?? ch.platform}
                  </td>
                  <td style={{ padding: '0 16px' }}>
                    <span className={`badge ${ch.env === 'test' ? 'badge-test' : 'badge-live'}`}>
                      <span className="badge-dot" />
                      {ch.env === 'test' ? 'Test' : 'Live'}
                    </span>
                  </td>
                  <td style={{ padding: '0 16px' }}>
                    {effectScores[ch.id] !== undefined ? (
                      (() => {
                        const score = effectScores[ch.id] as number;
                        return (
                          <span
                            title={`Effectiveness score: ${score}/100`}
                            style={{
                              fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
                              background: score >= 70 ? '#dcfce7' : score >= 40 ? '#fef3c7' : '#fee2e2',
                              color: score >= 70 ? '#166534' : score >= 40 ? '#92400e' : '#991b1b',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {score}/100
                          </span>
                        );
                      })()
                    ) : <span style={{ color: 'var(--color-text-disabled)', fontSize: 12 }}>—</span>}
                  </td>
                  <td style={{ padding: '0 16px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                      {ch.platform === 'sms' && <SmsBadge reg={smsReg} />}
                      <button
                        onClick={() => setKitChannelId(ch.id)}
                        className="btn btn-ghost"
                        style={{ fontSize: 12, padding: '4px 10px' }}
                      >
                        Partner kit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>}
    </div>
  );
}
