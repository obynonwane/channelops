'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { channels as channelsApi } from '../../../lib/api';

const PLATFORMS: { key: string; label: string; group: string; connectPath: string }[] = [
  { key: 'slack',       label: 'Slack',         group: 'Messaging',              connectPath: '/settings/integrations?platform=slack' },
  { key: 'teams',       label: 'Microsoft Teams', group: 'Messaging',              connectPath: '/settings/integrations?platform=teams' },
  { key: 'discord',     label: 'Discord',        group: 'Messaging',              connectPath: '/settings/integrations?platform=discord' },
  { key: 'telegram',    label: 'Telegram',       group: 'Messaging',              connectPath: '/settings/integrations?platform=telegram' },
  { key: 'whatsapp',    label: 'WhatsApp',       group: 'Mobile',                 connectPath: '/settings/integrations?platform=whatsapp' },
  { key: 'line',        label: 'Line',           group: 'Mobile',                 connectPath: '/settings/integrations?platform=line' },
  { key: 'viber',       label: 'Viber',          group: 'Mobile',                 connectPath: '/settings/integrations?platform=viber' },
  { key: 'sms',         label: 'SMS',            group: 'Mobile',                 connectPath: '/settings/integrations?platform=sms' },
  { key: 'email',       label: 'Email',          group: 'Email & Productivity',   connectPath: '/settings/integrations?platform=email' },
  { key: 'google_chat', label: 'Google Chat',    group: 'Email & Productivity',   connectPath: '/settings/integrations?platform=google_chat' },
  { key: 'mattermost',  label: 'Mattermost',     group: 'Self-hosted',            connectPath: '/settings/integrations?platform=mattermost' },
  { key: 'rocketchat',  label: 'Rocket.Chat',    group: 'Self-hosted',            connectPath: '/settings/integrations?platform=rocketchat' },
];

const GROUPS = ['Messaging', 'Mobile', 'Email & Productivity', 'Self-hosted'];

const PLATFORM_ICONS: Record<string, string> = {
  slack: '💬', teams: '🟦', discord: '🎮', telegram: '✈️',
  whatsapp: '📱', line: '🟢', viber: '💜', sms: '📨',
  email: '📧', google_chat: '🔵', mattermost: '⚡', rocketchat: '🚀',
};

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<'select' | 'connect'>('select');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hasChannels, setHasChannels] = useState<boolean | null>(null);

  // If org already has channels, skip wizard
  useEffect(() => {
    const dismissed = localStorage.getItem('onboarding_dismissed');
    if (dismissed) { router.replace('/dashboard'); return; }

    channelsApi.list()
      .then(r => {
        if (r.channels.length > 0) {
          router.replace('/dashboard');
        } else {
          setHasChannels(false);
        }
      })
      .catch(() => setHasChannels(false));
  }, [router]);

  function toggle(key: string) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function handleSkip() {
    localStorage.setItem('onboarding_dismissed', '1');
    router.push('/dashboard');
  }

  if (hasChannels === null) return null; // loading

  const selectedPlatforms = PLATFORMS.filter(p => selected.has(p.key));

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 16px', background: 'var(--color-bg)' }}>
      <div style={{ width: '100%', maxWidth: 560 }}>

        {/* Progress dots */}
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 32 }}>
          {['select', 'connect'].map((s, i) => (
            <div key={s} style={{
              width: step === s ? 24 : 8, height: 8, borderRadius: 4,
              background: step === s ? 'var(--color-brand)' : 'var(--color-border)',
              transition: 'width 200ms, background 200ms',
            }} />
          ))}
        </div>

        {step === 'select' && (
          <>
            <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--color-text)', marginBottom: 8, textAlign: 'center' }}>
              Which platforms do you use?
            </h1>
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', marginBottom: 28, fontSize: 15 }}>
              Select the ones you manage. You can add more any time.
            </p>

            {GROUPS.map(group => (
              <div key={group} style={{ marginBottom: 20 }}>
                <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                  {group}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {PLATFORMS.filter(p => p.group === group).map(p => {
                    const on = selected.has(p.key);
                    return (
                      <button
                        key={p.key}
                        onClick={() => toggle(p.key)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '12px 14px', borderRadius: 8,
                          border: `1.5px solid ${on ? 'var(--color-brand)' : 'var(--color-border)'}`,
                          background: on ? 'var(--color-brand-light)' : 'var(--color-surface)',
                          cursor: 'pointer', textAlign: 'left', transition: 'border-color 120ms, background 120ms',
                        }}
                      >
                        <span style={{ fontSize: 18 }}>{PLATFORM_ICONS[p.key]}</span>
                        <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)' }}>{p.label}</span>
                        {on && <span style={{ marginLeft: 'auto', color: 'var(--color-brand)', fontSize: 13 }}>✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              <button
                onClick={handleSkip}
                style={{ flex: 1, padding: '12px 0', borderRadius: 8, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 14 }}
              >
                Skip for now
              </button>
              <button
                onClick={() => { if (selected.size > 0) setStep('connect'); }}
                disabled={selected.size === 0}
                style={{
                  flex: 2, padding: '12px 0', borderRadius: 8, border: 'none',
                  background: selected.size > 0 ? 'var(--color-brand)' : 'var(--color-border)',
                  color: '#fff', cursor: selected.size > 0 ? 'pointer' : 'not-allowed',
                  fontSize: 14, fontWeight: 600, transition: 'background 120ms',
                }}
              >
                Continue →
              </button>
            </div>
          </>
        )}

        {step === 'connect' && (
          <>
            <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--color-text)', marginBottom: 8, textAlign: 'center' }}>
              Connect your first platform
            </h1>
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', marginBottom: 28, fontSize: 15 }}>
              Pick one to start. You can connect the others after.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {selectedPlatforms.map(p => (
                <a
                  key={p.key}
                  href={p.connectPath}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 14,
                    padding: '14px 18px', borderRadius: 10,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-surface)',
                    textDecoration: 'none', transition: 'border-color 120ms',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--color-brand-border)')}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--color-border)')}
                >
                  <span style={{ fontSize: 22 }}>{PLATFORM_ICONS[p.key]}</span>
                  <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--color-text)', flex: 1 }}>{p.label}</span>
                  <span style={{ color: 'var(--color-brand)', fontSize: 13, fontWeight: 500 }}>Connect →</span>
                </a>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              <button
                onClick={() => setStep('select')}
                style={{ flex: 1, padding: '12px 0', borderRadius: 8, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 14 }}
              >
                ← Back
              </button>
              <button
                onClick={handleSkip}
                style={{ flex: 2, padding: '12px 0', borderRadius: 8, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 14 }}
              >
                I'll connect later
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
