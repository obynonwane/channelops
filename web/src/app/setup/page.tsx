'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: res.statusText }))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export default function OrgSetupPage() {
  const router = useRouter();
  const [orgName, setOrgName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [displayNameTouched, setDisplayNameTouched] = useState(false);
  const [conflict, setConflict] = useState<{ domain: string } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const domainCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep display name in sync with org name until the user edits it manually
  useEffect(() => {
    if (!displayNameTouched) setDisplayName(orgName);
  }, [orgName, displayNameTouched]);

  // Duplicate domain check whenever org name changes
  useEffect(() => {
    if (domainCheckTimer.current) clearTimeout(domainCheckTimer.current);
    setConflict(null);
    if (!orgName.trim()) return;
    domainCheckTimer.current = setTimeout(async () => {
      try {
        const res = await apiFetch<{ conflict: boolean; domain?: string }>(
          `/api/onboarding/check-domain?email=${encodeURIComponent(orgName.trim())}`,
        );
        if (res.conflict && res.domain) setConflict({ domain: res.domain });
      } catch {
        /* non-fatal */
      }
    }, 600);
  }, [orgName]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!orgName.trim() || !displayName.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/onboarding/org-setup', {
        method: 'PATCH',
        body: JSON.stringify({ name: orgName.trim(), displayName: displayName.trim() }),
      });
      router.replace('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F7F6F3',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <div style={{ width: '100%', maxWidth: 480 }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 32 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: '#C84000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 18,
              fontWeight: 800,
              color: '#fff',
            }}
          >
            C
          </div>
          <span style={{ fontSize: 18, fontWeight: 800, color: '#0F0E0C', letterSpacing: '-0.02em' }}>ChannelOps</span>
        </div>

        {/* Card */}
        <div
          style={{
            background: '#fff',
            border: '1px solid #E5E3DF',
            borderRadius: 12,
            padding: '32px 36px',
            boxShadow: '0 2px 12px rgba(0,0,0,0.05)',
          }}
        >
          <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: '#0F0E0C', letterSpacing: '-0.02em' }}>
            Set up your organisation
          </h1>
          <p style={{ margin: '0 0 28px', fontSize: 14, color: '#6B7280', lineHeight: 1.5 }}>
            This takes 30 seconds. You can change both names any time in Settings.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)}>
            {/* Org name */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
                Organisation name
              </label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                autoFocus
                required
                placeholder="Acme Corp"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  border: '1.5px solid #D1CEC9',
                  borderRadius: 8,
                  fontSize: 14,
                  color: '#0F0E0C',
                  outline: 'none',
                  boxSizing: 'border-box',
                  transition: 'border-color 0.15s',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = '#C84000';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = '#D1CEC9';
                }}
              />
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#9CA3AF' }}>
                Internal only — appears in the dashboard, audit logs, and invoices.
              </p>

              {/* Duplicate domain warning */}
              {conflict && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '10px 14px',
                    background: '#fefce8',
                    border: '1px solid #fde68a',
                    borderRadius: 8,
                    fontSize: 13,
                    color: '#92400e',
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-start',
                  }}
                >
                  <span style={{ flexShrink: 0 }}>⚠️</span>
                  <span>
                    We found an existing ChannelOps account with <strong>@{conflict.domain}</strong> addresses. Did a
                    colleague already set up your team's account?{' '}
                    <a href="/sign-in" style={{ color: '#92400e', fontWeight: 600 }}>
                      Sign in instead →
                    </a>
                  </span>
                </div>
              )}
            </div>

            {/* Sender display name */}
            <div style={{ marginBottom: 24 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
                Sender display name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setDisplayNameTouched(true);
                }}
                required
                placeholder="Acme Corp Partner Updates"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  border: '1.5px solid #D1CEC9',
                  borderRadius: 8,
                  fontSize: 14,
                  color: '#0F0E0C',
                  outline: 'none',
                  boxSizing: 'border-box',
                  transition: 'border-color 0.15s',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = '#C84000';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = '#D1CEC9';
                }}
              />
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#9CA3AF' }}>
                Shown to your partners — appears as the sender name in Telegram, Email, WhatsApp, and more.
              </p>
            </div>

            {error && <p style={{ margin: '0 0 16px', fontSize: 13, color: '#C84000', lineHeight: 1.4 }}>{error}</p>}

            <button
              type="submit"
              disabled={saving || !orgName.trim() || !displayName.trim()}
              style={{
                width: '100%',
                padding: '11px',
                background: saving || !orgName.trim() || !displayName.trim() ? '#E5E3DF' : '#C84000',
                color: saving || !orgName.trim() || !displayName.trim() ? '#9CA3AF' : '#fff',
                border: 'none',
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 700,
                cursor: saving ? 'not-allowed' : 'pointer',
                transition: 'background 0.15s',
              }}
            >
              {saving ? 'Saving…' : 'Continue →'}
            </button>
          </form>
        </div>

        <p style={{ marginTop: 16, textAlign: 'center', fontSize: 12, color: '#9CA3AF' }}>
          You can skip this and fill it in later under Settings → Organisation.{' '}
          <button
            onClick={() => router.replace('/onboarding')}
            style={{
              color: '#6B7280',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: 12,
              padding: 0,
              textDecoration: 'underline',
            }}
          >
            Skip for now
          </button>
        </p>
      </div>
    </div>
  );
}
