'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { brandedReach } from '../../../../lib/api';
import type { BrandedReachSubscription } from '../../../../lib/api';
import { SUPPORT_EMAIL } from '@/lib/support-email';

function Card({ title, children, locked }: { title: string; children: React.ReactNode; locked?: boolean }) {
  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: 24,
        marginBottom: 20,
        position: 'relative',
        opacity: locked ? 0.65 : 1,
      }}
    >
      <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>{title}</h3>
      {locked && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(247,246,243,0.7)',
            zIndex: 2,
            fontSize: 13,
            color: 'var(--color-text-secondary)',
            flexDirection: 'column',
            gap: 8,
            backdropFilter: 'blur(1px)',
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="7" width="10" height="8" rx="1" />
            <path d="M5 7V5a3 3 0 0 1 6 0v2" />
          </svg>
          <span>Activate Branded Reach to enable these settings</span>
        </div>
      )}
      {children}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!checked)}
      style={{
        width: 36,
        height: 20,
        borderRadius: 10,
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        background: checked ? 'var(--color-brand)' : 'var(--color-border)',
        position: 'relative',
        flexShrink: 0,
        transition: 'background 150ms',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 2,
          left: checked ? 18 : 2,
          width: 16,
          height: 16,
          borderRadius: '50%',
          background: '#fff',
          transition: 'left 150ms',
          display: 'block',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }}
      />
    </button>
  );
}

export default function BrandedReachPage() {
  const [data, setData] = useState<BrandedReachSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [alphaDraft, setAlphaDraft] = useState('');
  const [alphaSubmitting, setAlphaSubmitting] = useState(false);
  const [alphaNote, setAlphaNote] = useState('');
  const [alphaError, setAlphaError] = useState('');
  const [footerDraft, setFooterDraft] = useState('');
  const [toast, setToast] = useState('');
  const [toastError, setToastError] = useState('');

  useEffect(() => {
    brandedReach
      .get()
      .then((d) => {
        setData(d);
        setAlphaDraft(d.alphaSenderId ?? '');
        setFooterDraft(d.customEmailFooter ?? '');
      })
      .catch(() => setToastError('Failed to load Branded Reach settings'))
      .finally(() => setLoading(false));
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  function showError(msg: string) {
    setToastError(msg);
    setTimeout(() => setToastError(''), 4000);
  }

  async function handleActivate() {
    setActivating(true);
    try {
      await brandedReach.activate();
      const updated = await brandedReach.get();
      setData(updated);
      showToast('Branded Reach activated');
    } catch {
      showError('Failed to activate. Please try again.');
    } finally {
      setActivating(false);
    }
  }

  async function handleToggle(field: 'showBrandInEmail' | 'showLogoInEmail', value: boolean) {
    if (!data?.isActive) return;
    const prev = data[field];
    setData((d) => (d ? { ...d, [field]: value } : d));
    try {
      await brandedReach.update({ [field]: value });
      showToast('Saved');
    } catch {
      setData((d) => (d ? { ...d, [field]: prev } : d));
      showError('Failed to save. Please try again.');
    }
  }

  async function handleSaveFooter() {
    if (!data?.isActive) return;
    setSaving(true);
    try {
      await brandedReach.update({ customEmailFooter: footerDraft || null });
      setData((prev) => (prev ? { ...prev, customEmailFooter: footerDraft || null } : prev));
      showToast('Footer saved');
    } catch {
      showError('Failed to save footer. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitAlpha() {
    if (!alphaDraft.trim()) return;
    setAlphaSubmitting(true);
    setAlphaError('');
    setAlphaNote('');
    try {
      const r = await brandedReach.submitAlphaSender(alphaDraft.trim());
      setData((prev) => (prev ? { ...prev, alphaSenderId: alphaDraft.trim(), alphaSenderApproved: true } : prev));
      setAlphaNote(r.note);
    } catch (err) {
      setAlphaError(err instanceof Error ? err.message : 'Failed to submit. Please try again.');
    } finally {
      setAlphaSubmitting(false);
    }
  }

  if (loading) {
    return <div style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>Loading…</div>;
  }

  const locked = !data?.isActive;

  return (
    <div style={{ maxWidth: 680 }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            background: '#0F0E0C',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: 8,
            fontSize: 13,
            zIndex: 100,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          }}
        >
          {toast}
        </div>
      )}
      {toastError && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            background: '#B91C1C',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: 8,
            fontSize: 13,
            zIndex: 100,
            boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
          }}
        >
          {toastError}
        </div>
      )}

      <div style={{ marginBottom: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--color-text)' }}>Branded Reach</h1>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              padding: '3px 8px',
              borderRadius: 6,
              background: 'var(--color-brand-light)',
              color: 'var(--color-brand)',
            }}
          >
            Add-on
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
          Elevate your brand presence across every channel — dedicated numbers, alphanumeric sender IDs, rich messaging,
          and custom email branding.
        </p>
      </div>

      {/* Status card */}
      <Card title="Subscription">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: data?.isActive ? '#22c55e' : 'var(--color-text-disabled)',
              }}
            />
            <span style={{ fontSize: 14, color: 'var(--color-text)' }}>
              {data?.isActive ? 'Active' : 'Not activated'}
            </span>
            {data?.isActive && data.activatedAt && (
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                since {new Date(data.activatedAt).toLocaleDateString()}
              </span>
            )}
          </div>
          {!data?.isActive ? (
            <button
              onClick={handleActivate}
              disabled={activating}
              style={{
                padding: '8px 18px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                background: 'var(--color-brand)',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                opacity: activating ? 0.7 : 1,
              }}
            >
              {activating ? 'Activating…' : 'Activate add-on'}
            </button>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              Manage in{' '}
              <Link href="/settings/billing" style={{ color: 'var(--color-brand)' }}>
                Billing settings
              </Link>
            </span>
          )}
        </div>
        <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          Includes dedicated WhatsApp and SMS numbers registered to your org name, a custom Telegram bot username, and
          alphanumeric sender IDs for international SMS. Activates within 24 hours.
        </p>
      </Card>

      {/* Email branding */}
      <Card title="Email Branding" locked={locked}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 14, color: 'var(--color-text)', fontWeight: 500 }}>Show company name in header</div>
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              Displays your org name in the email header
            </div>
          </div>
          <Toggle
            checked={data?.showBrandInEmail ?? true}
            onChange={(v) => handleToggle('showBrandInEmail', v)}
            disabled={locked}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 14, color: 'var(--color-text)', fontWeight: 500 }}>Show logo in header</div>
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              Displays your logo (set in{' '}
              <Link href="/settings/branding" style={{ color: 'var(--color-brand)' }}>
                Branding
              </Link>
              )
            </div>
          </div>
          <Toggle
            checked={data?.showLogoInEmail ?? true}
            onChange={(v) => handleToggle('showLogoInEmail', v)}
            disabled={locked}
          />
        </div>
        <div style={{ marginBottom: 12 }}>
          <label
            style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--color-text)', marginBottom: 6 }}
          >
            Custom footer text{' '}
            <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>(optional, max 500 chars)</span>
          </label>
          <textarea
            value={footerDraft}
            onChange={(e) => setFooterDraft(e.target.value)}
            maxLength={500}
            disabled={locked}
            placeholder="e.g. Sent on behalf of Acme Corp Partner Network. Questions? Contact partners@acmecorp.com"
            rows={3}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: 13,
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg)',
              color: 'var(--color-text)',
              fontFamily: 'inherit',
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{footerDraft.length}/500</span>
            <button
              onClick={handleSaveFooter}
              disabled={locked || saving}
              style={{
                padding: '6px 16px',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 500,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                color: 'var(--color-text)',
                cursor: locked ? 'not-allowed' : 'pointer',
                opacity: locked || saving ? 0.7 : 1,
              }}
            >
              {saving ? 'Saving…' : 'Save footer'}
            </button>
          </div>
        </div>
      </Card>

      {/* SMS Sender ID */}
      <Card title="SMS Sender ID" locked={locked}>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          Alphanumeric sender IDs replace the numeric phone number in recipients' inboxes with your brand name.
          <strong style={{ color: 'var(--color-text)' }}> Not supported for US phone numbers</strong> — those always use
          your registered phone number. Supported in UK, EU, Australia, and most international markets.
        </p>

        {data?.alphaSenderId && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 16,
              padding: '8px 12px',
              background: 'var(--color-surface-subtle)',
              borderRadius: 6,
            }}
          >
            <span style={{ fontSize: 13, fontFamily: 'monospace', fontWeight: 600, color: 'var(--color-text)' }}>
              {data.alphaSenderId}
            </span>
            {data.alphaSenderApproved ? (
              <span style={{ fontSize: 12, color: '#22c55e', fontWeight: 600 }}>✓ Approved</span>
            ) : (
              <span style={{ fontSize: 12, color: '#f59e0b', fontWeight: 600 }}>⏳ Pending approval</span>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <input
              type="text"
              value={alphaDraft}
              onChange={(e) => {
                const v = e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 11);
                setAlphaDraft(v);
              }}
              disabled={locked}
              placeholder="e.g. AcmeCorp"
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 6,
                fontSize: 13,
                border: '1px solid var(--color-border)',
                background: 'var(--color-bg)',
                color: 'var(--color-text)',
                boxSizing: 'border-box',
              }}
            />
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 4, display: 'block' }}>
              {alphaDraft.length}/11 · letters and digits only
            </span>
          </div>
          <button
            onClick={handleSubmitAlpha}
            disabled={locked || alphaSubmitting || alphaDraft.length < 2}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 500,
              border: 'none',
              background: 'var(--color-brand)',
              color: '#fff',
              cursor: locked || alphaDraft.length < 2 ? 'not-allowed' : 'pointer',
              opacity: locked || alphaSubmitting || alphaDraft.length < 2 ? 0.6 : 1,
              whiteSpace: 'nowrap',
            }}
          >
            {alphaSubmitting ? 'Submitting…' : 'Submit for approval'}
          </button>
        </div>
        {alphaNote && <p style={{ margin: '10px 0 0', fontSize: 13, color: '#22c55e' }}>{alphaNote}</p>}
        {alphaError && <p style={{ margin: '10px 0 0', fontSize: 13, color: '#ef4444' }}>{alphaError}</p>}
      </Card>

      {/* Dedicated numbers info */}
      <Card title="Dedicated Numbers" locked={locked}>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          With Branded Reach, you receive dedicated WhatsApp and SMS numbers registered to your organization name.
          Dedicated numbers are provisioned within 24 hours of activation.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 8,
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg)',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>WhatsApp number</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', fontFamily: 'monospace' }}>
              {data?.dedicatedWhatsappNumber ?? (data?.isActive ? 'Provisioning…' : '—')}
            </div>
            {data?.whatsappVerified && <div style={{ fontSize: 11, color: '#22c55e', marginTop: 4 }}>✓ Verified</div>}
          </div>
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 8,
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg)',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>SMS number</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', fontFamily: 'monospace' }}>
              {data?.dedicatedSmsNumber ?? (data?.isActive ? 'Provisioning…' : '—')}
            </div>
          </div>
        </div>
      </Card>

      {/* Telegram bot username */}
      <Card title="Telegram Bot Username" locked={locked}>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          Your custom Telegram bot username (e.g. <code style={{ fontFamily: 'monospace' }}>@AcmeCorpBot</code>) is
          provisioned under the ChannelOps service account. Partners share this username in their contacts — it shows
          your brand, not the generic ChannelOps bot.
        </p>
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 8,
            border: '1px solid var(--color-border)',
            background: 'var(--color-bg)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#229ED9">
            <path d="M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12 12-5.37 12-12S18.63 0 12 0zm5.56 8.19-2.05 9.66c-.15.68-.55.85-1.11.53l-3.08-2.27-1.48 1.43c-.16.16-.3.3-.62.3l.22-3.12 5.66-5.12c.25-.22-.05-.34-.38-.12L6.68 14.52l-3.02-.94c-.66-.21-.67-.66.14-.97l11.85-4.57c.55-.2 1.03.13.91.15z" />
          </svg>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', fontFamily: 'monospace' }}>
              {data?.telegramBotUsername
                ? `@${data.telegramBotUsername}`
                : data?.isActive
                  ? 'Contact support to request a username'
                  : '—'}
            </div>
            {data?.isActive && !data.telegramBotUsername && (
              <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                Email{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: 'var(--color-brand)' }}>
                  {SUPPORT_EMAIL}
                </a>{' '}
                with your preferred username to get started.
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
