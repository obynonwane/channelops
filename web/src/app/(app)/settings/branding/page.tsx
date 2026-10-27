'use client';

import { useState } from 'react';

const CARD: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--surface-border)',
  borderRadius: 12,
  padding: 20,
  marginBottom: 16,
};

const LABEL: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--color-text-secondary, #94a3b8)',
  marginBottom: 6,
  display: 'block',
};

const INPUT: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 6,
  fontSize: 13,
  color: 'inherit',
  outline: 'none',
  fontFamily: 'inherit',
  boxSizing: 'border-box',
};

export default function BrandingPage() {
  const [displayName, setDisplayName] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoFile(file);
    const url = URL.createObjectURL(file);
    setLogoPreview(url);
  }

  async function handleSave() {
    setSaving(true);
    await new Promise(r => setTimeout(r, 800));
    setSaved(true);
    setSaving(false);
    setTimeout(() => setSaved(false), 3000);
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold mb-2">Branding</h1>
      <p className="text-slate-400 text-sm mb-8">
        Customise how ChannelOps appears to your partners.
      </p>

      {/* Plan notice */}
      <div
        className="rounded-xl p-4 mb-6 flex items-start gap-3"
        style={{ background: 'rgba(250,204,21,0.06)', border: '1px solid rgba(250,204,21,0.2)' }}
      >
        <span className="text-yellow-400 shrink-0">⭐</span>
        <div>
          <p className="text-sm font-medium text-yellow-300">Growth plan and above</p>
          <p className="text-xs text-yellow-500 mt-0.5">
            Custom display name and logo are available on Growth, Scale, and Enterprise plans.
            Your messages currently show as sent from <strong>ChannelOps</strong> on shared infrastructure.{' '}
            <a href="/settings/billing" className="text-yellow-400 hover:text-yellow-300">Upgrade →</a>
          </p>
        </div>
      </div>

      {/* Display name */}
      <div style={CARD}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Display name</p>
        <div className="mb-3">
          <label style={LABEL}>
            Organisation display name
          </label>
          <input
            type="text"
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            style={INPUT}
            placeholder="Acme Corp"
          />
          <p className="text-xs text-slate-500 mt-1.5">
            Shown in Telegram messages, email sender name, and the partner invite page.
          </p>
        </div>
      </div>

      {/* Logo */}
      <div style={CARD}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">Logo</p>
        <div className="flex items-start gap-4">
          <div
            className="rounded-lg flex items-center justify-center shrink-0"
            style={{
              width: 64, height: 64,
              background: logoPreview ? 'transparent' : 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
            }}
          >
            {logoPreview ? (
              <img src={logoPreview} alt="Logo preview" className="w-full h-full object-contain rounded-lg" />
            ) : (
              <span className="text-slate-600 text-2xl">🖼</span>
            )}
          </div>
          <div className="flex-1">
            <label
              className="cursor-pointer inline-flex items-center gap-2 text-sm px-3 py-2 rounded-lg transition-colors"
              style={{ border: '1px solid rgba(255,255,255,0.15)', color: '#94a3b8' }}
            >
              {logoFile ? logoFile.name : 'Upload logo (PNG or JPG)'}
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoChange}
                className="hidden"
              />
            </label>
            <p className="text-xs text-slate-500 mt-1.5">
              Recommended: 200×200px or larger, square. Shown in Teams Adaptive Cards and email headers.
            </p>
          </div>
        </div>
      </div>

      {/* Shared infrastructure disclosure */}
      <div style={CARD}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">What partners see</p>
        <div className="space-y-3">
          {[
            { platform: 'Slack', current: 'ChannelOps bot', upgraded: 'ChannelOps (display name only)' },
            { platform: 'Telegram', current: '@ChannelOpsBot', upgraded: 'Your display name in messages' },
            { platform: 'Discord', current: 'ChannelOps#0000', upgraded: 'ChannelOps (display name only)' },
            { platform: 'WhatsApp', current: 'Shared virtual number', upgraded: 'Dedicated number (Branded Add-on)' },
            { platform: 'Email', current: 'via channelops.io', upgraded: 'via yourdomain.com (Growth+)' },
            { platform: 'SMS', current: 'Shared number pool', upgraded: 'Dedicated number (Branded Add-on)' },
          ].map(row => (
            <div key={row.platform} className="flex items-center gap-3 text-sm">
              <span className="w-20 text-slate-400 font-medium shrink-0">{row.platform}</span>
              <span className="text-slate-500 flex-1">{row.current}</span>
              <span className="text-slate-400 text-xs">→ Growth+: {row.upgraded}</span>
            </div>
          ))}
        </div>
        <div
          className="mt-4 rounded-lg p-3"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          <p className="text-xs text-slate-400">
            <strong className="text-slate-300">Branded Reach Add-on</strong> (Scale plan · $49/mo):{' '}
            Dedicated WhatsApp number + dedicated SMS number + custom Telegram bot username.
            Self-serve. Activates within 24 hours.{' '}
            <a href="/pricing" className="text-blue-400 hover:text-blue-300">See pricing →</a>
          </p>
        </div>
      </div>

      {/* Save */}
      <div className="flex items-center gap-3 mt-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="text-sm px-5 py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
          style={{ background: '#C84000', color: '#fff' }}
        >
          {saving ? 'Saving…' : 'Save branding'}
        </button>
        {saved && (
          <span className="text-sm text-green-400">Saved ✓</span>
        )}
      </div>
    </div>
  );
}
