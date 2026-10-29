'use client';

import { useState, useEffect } from 'react';

type Credential = { id: string; provider: string; keyHint: string; verified: boolean };

const PROVIDERS = [
  { id: 'anthropic', name: 'Anthropic', description: 'AI message formatting and auto-translation.', placeholder: 'sk-ant-…' },
  { id: 'resend', name: 'Resend', description: 'Email announcement sending.', placeholder: 're_…' },
  { id: 'twilio', name: 'Twilio', description: 'SMS announcements. Enter as: accountSid:authToken', placeholder: 'ACxxxxx:authtoken' },
  { id: 'slack', name: 'Slack', description: 'Slack workspace bot token.', placeholder: 'xoxb-…' },
];

export default function BYOKPage() {
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [keyValue, setKeyValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/settings/byok', { credentials: 'include' })
      .then(r => r.json())
      .then((d: { credentials: Credential[] }) => setCredentials(d.credentials ?? []));
  }, []);

  const credMap = Object.fromEntries(credentials.map(c => [c.provider, c]));

  async function save(provider: string) {
    setSaving(true); setError('');
    try {
      const r = await fetch(`/api/settings/byok/${provider}`, {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: keyValue }),
      });
      if (!r.ok) { setError('Failed to save. Check the key and try again.'); return; }
      const d = await r.json() as { credential: Credential };
      setCredentials(prev => [...prev.filter(c => c.provider !== provider), d.credential]);
      setEditing(null); setKeyValue('');
    } finally { setSaving(false); }
  }

  async function remove(provider: string) {
    if (!confirm('Remove this key?')) return;
    await fetch(`/api/settings/byok/${provider}`, { method: 'DELETE', credentials: 'include' });
    setCredentials(prev => prev.filter(c => c.provider !== provider));
  }

  return (
    <div style={{ padding: '24px', maxWidth: '640px' }}>
      <h1 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '8px' }}>Bring Your Own Key</h1>
      <p style={{ color: '#6B7280', fontSize: '14px', marginBottom: '24px' }}>
        Enterprise plan. Supply your own API keys so traffic uses your accounts for these providers.
      </p>

      {PROVIDERS.map(p => {
        const cred = credMap[p.id];
        return (
          <div key={p.id} style={{ border: '1px solid #E5E7EB', borderRadius: '8px', padding: '16px', marginBottom: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, marginBottom: '4px' }}>{p.name}</div>
                <div style={{ fontSize: '13px', color: '#6B7280' }}>{p.description}</div>
                {cred && (
                  <div style={{ marginTop: '6px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontFamily: 'monospace', background: '#F3F4F6', padding: '2px 6px', borderRadius: '4px' }}>{cred.keyHint}</span>
                    <span style={{ color: cred.verified ? '#10B981' : '#F59E0B' }}>
                      {cred.verified ? '✓ Verified' : '⚠ Unverified'}
                    </span>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px', marginLeft: '12px', flexShrink: 0 }}>
                {cred && (
                  <button onClick={() => remove(p.id)}
                    style={{ fontSize: '13px', color: '#EF4444', background: 'none', border: '1px solid #FCA5A5', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer' }}>
                    Remove
                  </button>
                )}
                <button onClick={() => { setEditing(p.id); setKeyValue(''); setError(''); }}
                  style={{ fontSize: '13px', color: '#C84000', background: 'none', border: '1px solid #C84000', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer' }}>
                  {cred ? 'Replace' : 'Add key'}
                </button>
              </div>
            </div>

            {editing === p.id && (
              <div style={{ marginTop: '12px' }}>
                <input type="password" value={keyValue} onChange={e => setKeyValue(e.target.value)}
                  placeholder={p.placeholder}
                  style={{ width: '100%', border: '1px solid #E5E7EB', borderRadius: '6px', padding: '8px 12px', fontSize: '14px', boxSizing: 'border-box' }} />
                {error && <div style={{ color: '#EF4444', fontSize: '13px', marginTop: '4px' }}>{error}</div>}
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <button onClick={() => save(p.id)} disabled={!keyValue || saving}
                    style={{ background: '#C84000', color: '#fff', border: 'none', borderRadius: '6px', padding: '6px 14px', fontSize: '14px', cursor: 'pointer', opacity: (!keyValue || saving) ? 0.6 : 1 }}>
                    {saving ? 'Saving…' : 'Save & verify'}
                  </button>
                  <button onClick={() => { setEditing(null); setKeyValue(''); }}
                    style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '6px', padding: '6px 14px', fontSize: '14px', cursor: 'pointer' }}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
