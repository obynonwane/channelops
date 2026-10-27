'use client';

import { useState } from 'react';

const CARD: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--surface-border)',
  borderRadius: 12,
  padding: 20,
  marginBottom: 16,
};

type CrmPlatform = {
  id: string;
  name: string;
  logo: string;
  description: string;
  status: 'connected' | 'disconnected';
  tier: 'growth' | 'all';
};

const CRM_PLATFORMS: CrmPlatform[] = [
  {
    id: 'hubspot',
    name: 'HubSpot',
    logo: '🟠',
    description: 'Sync contacts and companies. Auto-tag partners from HubSpot deals.',
    status: 'disconnected',
    tier: 'growth',
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    logo: '☁️',
    description: 'Pull partner accounts from Salesforce. Keep partner lists in sync automatically.',
    status: 'disconnected',
    tier: 'growth',
  },
  {
    id: 'pipedrive',
    name: 'Pipedrive',
    logo: '🎯',
    description: 'Sync deals and contacts. Map deal stage to partner status.',
    status: 'disconnected',
    tier: 'growth',
  },
  {
    id: 'attio',
    name: 'Attio',
    logo: '🔷',
    description: 'Pull workspace members from Attio lists as ChannelOps partners.',
    status: 'disconnected',
    tier: 'growth',
  },
];

export default function CrmPage() {
  const [platforms, setPlatforms] = useState(CRM_PLATFORMS);
  const [connecting, setConnecting] = useState<string | null>(null);

  async function handleConnect(id: string) {
    setConnecting(id);
    await new Promise(r => setTimeout(r, 1200));
    setPlatforms(prev =>
      prev.map(p => p.id === id ? { ...p, status: 'connected' } : p)
    );
    setConnecting(null);
  }

  function handleDisconnect(id: string) {
    setPlatforms(prev =>
      prev.map(p => p.id === id ? { ...p, status: 'disconnected' } : p)
    );
  }

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold mb-2">CRM Integration</h1>
      <p className="text-slate-400 text-sm mb-8">
        Connect your CRM to keep partner lists in sync automatically.
      </p>

      {/* How it works */}
      <div style={CARD}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-4">How it works</p>
        <div className="flex gap-6 flex-wrap">
          {[
            { step: '1', label: 'Connect', desc: 'Authorise your CRM account' },
            { step: '2', label: 'Map fields', desc: 'Match CRM contacts to ChannelOps partners' },
            { step: '3', label: 'Auto-synced', desc: 'Partners stay in sync automatically' },
          ].map(s => (
            <div key={s.step} className="flex items-start gap-3 flex-1 min-w-[140px]">
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold"
                style={{ background: '#C84000', color: '#fff' }}
              >
                {s.step}
              </div>
              <div>
                <p className="text-sm font-medium">{s.label}</p>
                <p className="text-xs text-slate-500">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Plan notice */}
      <div
        className="rounded-xl p-4 mb-6 flex items-start gap-3"
        style={{ background: 'rgba(250,204,21,0.06)', border: '1px solid rgba(250,204,21,0.2)' }}
      >
        <span className="text-yellow-400 shrink-0">⭐</span>
        <p className="text-xs text-yellow-500">
          CRM sync is available on Growth and above.{' '}
          <a href="/settings/billing" className="text-yellow-400 hover:text-yellow-300">Upgrade →</a>
        </p>
      </div>

      {/* CRM platforms */}
      <div className="space-y-3">
        {platforms.map(platform => (
          <div
            key={platform.id}
            className="rounded-xl p-4 flex items-center gap-4"
            style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
          >
            <span className="text-2xl shrink-0">{platform.logo}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <p className="text-sm font-semibold">{platform.name}</p>
                <span
                  className="text-xs px-1.5 py-0.5 rounded-full"
                  style={{
                    background: platform.status === 'connected' ? 'rgba(74,222,128,0.12)' : 'rgba(100,116,139,0.15)',
                    color: platform.status === 'connected' ? '#4ADE80' : '#64748B',
                  }}
                >
                  {platform.status === 'connected' ? 'Connected' : 'Not connected'}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">{platform.description}</p>
            </div>
            {platform.status === 'connected' ? (
              <button
                onClick={() => handleDisconnect(platform.id)}
                className="text-xs text-red-400 hover:text-red-300 transition-colors shrink-0"
                style={{ border: '1px solid rgba(248,113,113,0.2)', borderRadius: 6, padding: '5px 10px' }}
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={() => handleConnect(platform.id)}
                disabled={connecting === platform.id}
                className="text-xs font-medium transition-colors shrink-0 disabled:opacity-50"
                style={{ background: '#C84000', color: '#fff', borderRadius: 6, padding: '5px 12px', border: 'none', cursor: 'pointer' }}
              >
                {connecting === platform.id ? 'Connecting…' : 'Connect'}
              </button>
            )}
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-600 mt-6">
        More integrations coming: Notion, Airtable, Google Sheets.{' '}
        <a href="mailto:hello@channelops.io" className="text-blue-400 hover:text-blue-300">Request one →</a>
      </p>
    </div>
  );
}
