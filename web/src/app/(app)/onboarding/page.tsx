'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { channels as channelsApi } from '../../../lib/api';

type SpeedTier = 'now' | 'hours' | 'days' | null;
type Step = 'speed' | 'select' | 'expectations' | 'connect';

interface Platform {
  key: string;
  label: string;
  icon: string;
  setupTime: string;
  setupEmoji: string;
  setupMinutes: number; // for sorting; 0=instant, 30=30min, 1440=1day, 7200=5days
  speedTiers: SpeedTier[];
  description: string;
  connectPath: string;
  requiresApproval: boolean;
  approvalDays?: string;
  approvalBody?: string;
}

const PLATFORMS: Platform[] = [
  {
    key: 'telegram',
    label: 'Telegram',
    icon: '✈️',
    setupTime: '2 min',
    setupEmoji: '⚡',
    setupMinutes: 2,
    speedTiers: ['now'],
    description: 'Add our bot to your group, ready instantly',
    connectPath: '/settings/integrations?platform=telegram',
    requiresApproval: false,
  },
  {
    key: 'discord',
    label: 'Discord',
    icon: '🎮',
    setupTime: '3 min',
    setupEmoji: '⚡',
    setupMinutes: 3,
    speedTiers: ['now'],
    description: 'OAuth, ready in minutes',
    connectPath: '/settings/integrations?platform=discord',
    requiresApproval: false,
  },
  {
    key: 'slack',
    label: 'Slack',
    icon: '💬',
    setupTime: '5 min',
    setupEmoji: '⚡',
    setupMinutes: 5,
    speedTiers: ['now', 'hours'],
    description: 'OAuth, ready in minutes',
    connectPath: '/settings/integrations?platform=slack',
    requiresApproval: false,
  },
  {
    key: 'mattermost',
    label: 'Mattermost',
    icon: '⚡',
    setupTime: '5 min',
    setupEmoji: '⚡',
    setupMinutes: 5,
    speedTiers: ['now', 'hours'],
    description: 'Webhook URL, ready instantly',
    connectPath: '/settings/integrations?platform=mattermost',
    requiresApproval: false,
  },
  {
    key: 'rocketchat',
    label: 'Rocket.Chat',
    icon: '🚀',
    setupTime: '5 min',
    setupEmoji: '⚡',
    setupMinutes: 5,
    speedTiers: ['now', 'hours'],
    description: 'Webhook URL, ready instantly',
    connectPath: '/settings/integrations?platform=rocketchat',
    requiresApproval: false,
  },
  {
    key: 'email',
    label: 'Email',
    icon: '📧',
    setupTime: '30 min',
    setupEmoji: '🕐',
    setupMinutes: 30,
    speedTiers: ['hours'],
    description: 'Resend/Mailtrap, ready same day',
    connectPath: '/settings/integrations?platform=email',
    requiresApproval: false,
  },
  {
    key: 'teams',
    label: 'Microsoft Teams',
    icon: '🟦',
    setupTime: '1–5 days',
    setupEmoji: '📅',
    setupMinutes: 1440,
    speedTiers: ['days'],
    description: 'Azure AD OAuth, tenant admin approval',
    connectPath: '/settings/integrations?platform=teams',
    requiresApproval: true,
    approvalDays: '1–5 days',
    approvalBody:
      'Microsoft Teams requires your tenant administrator to approve the app install. This typically takes 1–5 business days.',
  },
  {
    key: 'google_chat',
    label: 'Google Chat',
    icon: '🔵',
    setupTime: '1–3 days',
    setupEmoji: '📅',
    setupMinutes: 1440,
    speedTiers: ['days'],
    description: 'Google OAuth, workspace approval',
    connectPath: '/settings/integrations?platform=google_chat',
    requiresApproval: true,
    approvalDays: '1–3 days',
    approvalBody:
      'Google Chat requires Google Workspace admin approval to install a chat app. This typically takes 1–3 business days.',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    icon: '📱',
    setupTime: '1–3 days',
    setupEmoji: '📅',
    setupMinutes: 2880,
    speedTiers: ['days'],
    description: 'Meta Business Verification required',
    connectPath: '/settings/integrations?platform=whatsapp',
    requiresApproval: true,
    approvalDays: '1–3 days',
    approvalBody:
      'WhatsApp requires Meta Business Verification. Meta reviews your business account — this typically takes 1–3 business days. Your trial is paused until approval completes.',
  },
  {
    key: 'viber',
    label: 'Viber',
    icon: '💜',
    setupTime: '1–3 days',
    setupEmoji: '📅',
    setupMinutes: 2880,
    speedTiers: ['days'],
    description: 'Connect your Viber account, review required',
    connectPath: '/settings/integrations?platform=viber',
    requiresApproval: true,
    approvalDays: '1–3 days',
    approvalBody:
      'Viber requires a business account from Viber for Business. Review and approval typically takes 1–3 business days.',
  },
  {
    key: 'line',
    label: 'Line',
    icon: '🟢',
    setupTime: '2–5 days',
    setupEmoji: '📅',
    setupMinutes: 4320,
    speedTiers: ['days'],
    description: 'Line Official Account, review required',
    connectPath: '/settings/integrations?platform=line',
    requiresApproval: true,
    approvalDays: '2–5 days',
    approvalBody:
      'Line requires an Official Account application, reviewed by Line Corp. Approval typically takes 2–5 business days.',
  },
  {
    key: 'sms',
    label: 'SMS',
    icon: '📨',
    setupTime: '1–2 days',
    setupEmoji: '📅',
    setupMinutes: 1440,
    speedTiers: ['days'],
    description: 'Twilio + 10DLC registration required',
    connectPath: '/settings/integrations?platform=sms',
    requiresApproval: true,
    approvalDays: '1–2 days',
    approvalBody:
      'SMS in the US requires 10DLC brand and campaign registration with carriers. This typically takes 1–2 business days.',
  },
];

const SPEED_OPTIONS: { value: SpeedTier; label: string; sub: string; platforms: string }[] = [
  {
    value: 'now',
    label: '⚡ Right now (under 5 minutes)',
    sub: 'Telegram, Discord, Slack — ready today',
    platforms: 'Telegram, Discord, Slack, Mattermost, Rocket.Chat',
  },
  { value: 'hours', label: '🕐 Within a few hours', sub: 'Email or Slack, ready same day', platforms: 'Email, Slack' },
  {
    value: 'days',
    label: '📅 I can wait a few days',
    sub: 'WhatsApp, Teams, SMS require external approvals',
    platforms: 'WhatsApp, SMS, Teams, Google Chat, Line, Viber',
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('speed');
  const [speedTier, setSpeedTier] = useState<SpeedTier>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hasChannels, setHasChannels] = useState<boolean | null>(null);

  useEffect(() => {
    const dismissed = localStorage.getItem('onboarding_dismissed');
    if (dismissed) {
      router.replace('/dashboard');
      return;
    }
    channelsApi
      .list()
      .then((r) => {
        if (r.channels.length > 0) router.replace('/dashboard');
        else setHasChannels(false);
      })
      .catch(() => setHasChannels(false));
  }, [router]);

  function toggle(key: string) {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  }

  function skip() {
    localStorage.setItem('onboarding_dismissed', '1');
    router.push('/dashboard');
  }

  const filteredPlatforms = speedTier
    ? PLATFORMS.filter((p) => p.speedTiers.includes(speedTier)).sort((a, b) => a.setupMinutes - b.setupMinutes)
    : [...PLATFORMS].sort((a, b) => a.setupMinutes - b.setupMinutes);

  const selectedPlatforms = PLATFORMS.filter((p) => selected.has(p.key)).sort(
    (a, b) => a.setupMinutes - b.setupMinutes,
  );
  const slowSelected = selectedPlatforms.filter((p) => p.requiresApproval);
  const fastSelected = selectedPlatforms.filter((p) => !p.requiresApproval);

  const totalSteps = 4;
  const stepIndex = { speed: 0, select: 1, expectations: 2, connect: 3 }[step];

  if (hasChannels === null) return null;

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        background: 'var(--color-bg)',
      }}
    >
      <div style={{ width: '100%', maxWidth: 580 }}>
        {/* Progress dots */}
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 32 }}>
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              style={{
                width: i === stepIndex ? 24 : 8,
                height: 8,
                borderRadius: 4,
                background: i <= stepIndex ? 'var(--color-brand)' : 'var(--color-border)',
                transition: 'width 200ms, background 200ms',
              }}
            />
          ))}
        </div>

        {/* Step 0: Speed tier */}
        {step === 'speed' && (
          <>
            <h1
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: 'var(--color-text)',
                marginBottom: 8,
                textAlign: 'center',
              }}
            >
              How quickly do you need your first send?
            </h1>
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', marginBottom: 28, fontSize: 15 }}>
              Some platforms are ready in minutes. Others require business verification that can take a few days.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {SPEED_OPTIONS.map((opt) => {
                const active = speedTier === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => setSpeedTier(opt.value)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 4,
                      padding: '16px 18px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      textAlign: 'left',
                      border: `1.5px solid ${active ? 'var(--color-brand)' : 'var(--color-border)'}`,
                      background: active
                        ? 'color-mix(in srgb, var(--color-brand) 8%, var(--color-bg))'
                        : 'var(--color-surface)',
                      transition: 'border-color 120ms, background 120ms',
                    }}
                  >
                    <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>{opt.label}</span>
                    <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{opt.sub}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              <button
                onClick={skip}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'transparent',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                Skip for now
              </button>
              <button
                onClick={() => {
                  if (speedTier) setStep('select');
                }}
                disabled={!speedTier}
                style={{
                  flex: 2,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: 'none',
                  background: speedTier ? 'var(--color-brand)' : 'var(--color-border)',
                  color: '#fff',
                  cursor: speedTier ? 'pointer' : 'not-allowed',
                  fontSize: 14,
                  fontWeight: 600,
                  transition: 'background 120ms',
                }}
              >
                Continue →
              </button>
            </div>
          </>
        )}

        {/* Step 1: Select platforms */}
        {step === 'select' && (
          <>
            <h1
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: 'var(--color-text)',
                marginBottom: 8,
                textAlign: 'center',
              }}
            >
              Which platforms do your partners use?
            </h1>
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', marginBottom: 24, fontSize: 15 }}>
              Select all that apply. Setup time shown so you know what to expect.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 24 }}>
              {filteredPlatforms.map((p) => {
                const on = selected.has(p.key);
                return (
                  <button
                    key={p.key}
                    onClick={() => toggle(p.key)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 4,
                      padding: '12px 14px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      textAlign: 'left',
                      border: `1.5px solid ${on ? 'var(--color-brand)' : 'var(--color-border)'}`,
                      background: on
                        ? 'color-mix(in srgb, var(--color-brand) 8%, var(--color-bg))'
                        : 'var(--color-surface)',
                      transition: 'border-color 120ms, background 120ms',
                    }}
                  >
                    <div
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 18 }}>{p.icon}</span>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{p.label}</span>
                      </div>
                      {on && <span style={{ color: 'var(--color-brand)', fontSize: 13 }}>✓</span>}
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 500,
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: p.requiresApproval ? 'var(--color-error-light)' : 'var(--color-success-light)',
                        color: p.requiresApproval ? 'var(--color-error)' : 'var(--color-success)',
                      }}
                    >
                      {p.setupEmoji} {p.setupTime}
                    </span>
                  </button>
                );
              })}
            </div>

            {speedTier !== null && (
              <button
                onClick={() => {
                  setSpeedTier(null);
                }}
                style={{
                  width: '100%',
                  marginBottom: 16,
                  padding: '10px',
                  borderRadius: 8,
                  border: '1px dashed var(--color-border)',
                  background: 'transparent',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                Show all platforms (including slower ones)
              </button>
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => setStep('speed')}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'transparent',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                ← Back
              </button>
              <button
                onClick={() => {
                  if (selected.size === 0) return;
                  if (slowSelected.length > 0) {
                    setStep('expectations');
                  } else {
                    setStep('connect');
                  }
                }}
                disabled={selected.size === 0}
                style={{
                  flex: 2,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: 'none',
                  background: selected.size > 0 ? 'var(--color-brand)' : 'var(--color-border)',
                  color: '#fff',
                  cursor: selected.size > 0 ? 'pointer' : 'not-allowed',
                  fontSize: 14,
                  fontWeight: 600,
                  transition: 'background 120ms',
                }}
              >
                Continue →
              </button>
            </div>
          </>
        )}

        {/* Step 2: Expectations for slow platforms */}
        {step === 'expectations' && (
          <>
            <h1
              style={{
                fontSize: 24,
                fontWeight: 700,
                color: 'var(--color-text)',
                marginBottom: 8,
                textAlign: 'center',
              }}
            >
              Here&apos;s what to expect
            </h1>
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', marginBottom: 24, fontSize: 15 }}>
              Some of your selected platforms need external approval. We&apos;ll run those in the background while you
              get started with the fast ones.
            </p>

            {fastSelected.length > 0 && (
              <div
                style={{
                  marginBottom: 20,
                  padding: '16px 18px',
                  borderRadius: 10,
                  background: 'var(--color-success-light)',
                  border: '1px solid var(--color-success)',
                }}
              >
                <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--color-success)' }}>
                  ⚡ Start sending today
                </p>
                {fastSelected.map((p) => (
                  <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                    <span>{p.icon}</span>
                    <span style={{ fontSize: 14, color: 'var(--color-text)', fontWeight: 500 }}>{p.label}</span>
                    <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                      {p.setupTime}
                    </span>
                    <a
                      href={p.connectPath}
                      style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-brand)', textDecoration: 'none' }}
                    >
                      Connect →
                    </a>
                  </div>
                ))}
              </div>
            )}

            {slowSelected.length > 0 && (
              <div
                style={{
                  marginBottom: 20,
                  padding: '16px 18px',
                  borderRadius: 10,
                  background: 'var(--color-warning-light)',
                  border: '1px solid var(--color-warning)',
                }}
              >
                <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--color-warning)' }}>
                  📋 Submit today — runs in the background
                </p>
                {slowSelected.map((p) => (
                  <div key={p.key} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                      <span>{p.icon}</span>
                      <span style={{ fontSize: 14, color: 'var(--color-text)', fontWeight: 500 }}>{p.label}</span>
                      <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--color-warning)' }}>
                        {p.approvalDays}
                      </span>
                    </div>
                    {p.approvalBody && (
                      <p
                        style={{
                          margin: '0 0 4px 28px',
                          fontSize: 12,
                          color: 'var(--color-text-secondary)',
                          lineHeight: 1.5,
                        }}
                      >
                        {p.approvalBody}
                      </p>
                    )}
                  </div>
                ))}
                <div
                  style={{
                    marginTop: 12,
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'var(--color-warning-light)',
                  }}
                >
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--color-warning)', fontWeight: 500 }}>
                    ⏸ Your trial clock pauses while these are pending approval — you&apos;ll get the full trial once
                    they&apos;re live.
                  </p>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button
                onClick={() => setStep('select')}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'transparent',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                ← Back
              </button>
              <button
                onClick={() => setStep('connect')}
                style={{
                  flex: 2,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: 'none',
                  background: 'var(--color-brand-ink)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                Got it — start connecting →
              </button>
            </div>
          </>
        )}

        {/* Step 3: Connect */}
        {step === 'connect' && (
          <>
            <h1
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: 'var(--color-text)',
                marginBottom: 8,
                textAlign: 'center',
              }}
            >
              Connect your first platform
            </h1>
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', marginBottom: 20, fontSize: 15 }}>
              Start with the fastest one — you can connect the others right after.
            </p>

            {fastSelected.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <p
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: 8,
                  }}
                >
                  Ready in minutes
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {fastSelected.map((p) => (
                    <a
                      key={p.key}
                      href={p.connectPath}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '14px 18px',
                        borderRadius: 10,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-surface)',
                        textDecoration: 'none',
                      }}
                    >
                      <span style={{ fontSize: 22 }}>{p.icon}</span>
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
                          {p.label}
                        </p>
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.description}</p>
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: 'var(--color-success-light)',
                          color: 'var(--color-success)',
                          fontWeight: 500,
                        }}
                      >
                        ⚡ {p.setupTime}
                      </span>
                      <span style={{ color: 'var(--color-brand)', fontSize: 13, fontWeight: 600 }}>Connect →</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {slowSelected.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <p
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: 8,
                  }}
                >
                  Submit today — approval takes a few days
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {slowSelected.map((p) => (
                    <a
                      key={p.key}
                      href={p.connectPath}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '14px 18px',
                        borderRadius: 10,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-surface)',
                        textDecoration: 'none',
                      }}
                    >
                      <span style={{ fontSize: 22 }}>{p.icon}</span>
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
                          {p.label}
                        </p>
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.description}</p>
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: 'var(--color-warning-light)',
                          color: 'var(--color-warning)',
                          fontWeight: 500,
                        }}
                      >
                        📅 {p.setupTime}
                      </span>
                      <span style={{ color: 'var(--color-brand)', fontSize: 13, fontWeight: 600 }}>Start →</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {selectedPlatforms.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {PLATFORMS.slice(0, 4).map((p) => (
                  <a
                    key={p.key}
                    href={p.connectPath}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '14px 18px',
                      borderRadius: 10,
                      border: '1px solid var(--color-border)',
                      background: 'var(--color-surface)',
                      textDecoration: 'none',
                    }}
                  >
                    <span style={{ fontSize: 22 }}>{p.icon}</span>
                    <span style={{ flex: 1, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                      {p.label}
                    </span>
                    <span style={{ color: 'var(--color-brand)', fontSize: 13, fontWeight: 600 }}>Connect →</span>
                  </a>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button
                onClick={() => setStep(slowSelected.length > 0 ? 'expectations' : 'select')}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'transparent',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                ← Back
              </button>
              <button
                onClick={skip}
                style={{
                  flex: 2,
                  padding: '12px 0',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'transparent',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                I&apos;ll connect later
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
