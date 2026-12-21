'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { auth } from '../lib/api';

/* ─── Brand constants ───────────────────────────────────────────────────── */
const BRAND = '#C84000';
const INK = '#0F172A';
const INK_MED = '#475569';
const INK_SUB = '#94A3B8';
const BORDER = '#E8E5E0';

/* ─── Logo mark ─────────────────────────────────────────────────────────── */
export function AuthLogo({ size = 22 }: { size?: number }) {
  return (
    <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
      <img src="/logo_orange.png" alt="" aria-hidden style={{ height: size, width: 'auto', display: 'block' }} />
      <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em', color: INK }}>ChannelOps</span>
    </Link>
  );
}

/* ─── Social buttons ────────────────────────────────────────────────────── */
export function SocialButton({ provider, label, icon }: { provider: string; label: string; icon: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function handleClick() {
    if (busy) return;
    setFailed(false);
    setBusy(true);
    try {
      const { url } = await auth.socialSignIn(provider, `${window.location.origin}/dashboard`);
      if (!url) throw new Error('no address');
      window.location.href = url;
    } catch (err) {
      console.error('[sign-in] could not start social sign-in', err);
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <div style={{ flex: 1 }}>
      <button
        type="button"
        onClick={handleClick}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          width: '100%',
          padding: '10px 12px',
          borderRadius: 8,
          cursor: 'pointer',
          fontSize: 13,
          fontWeight: 500,
          background: '#fff',
          border: `1px solid ${BORDER}`,
          color: INK,
          transition: 'background 120ms, border-color 120ms',
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = '#FAFAF9';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = '#fff';
        }}
      >
        {icon}
        Continue with {label}
      </button>
      {failed && (
        <p role="alert" style={{ margin: '6px 0 0', fontSize: 12, color: BRAND }}>
          We could not start sign-in with {label}. Please try again.
        </p>
      )}
    </div>
  );
}

/* ─── Password input with show/hide toggle ──────────────────────────────── */
export function PasswordInput({
  value,
  onChange,
  placeholder = '••••••••',
  autoComplete = 'current-password',
  minLength,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  minLength?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <input
        type={show ? 'text' : 'password'}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input"
        placeholder={placeholder}
        autoComplete={autoComplete}
        {...(minLength != null ? { minLength } : {})}
        style={{ paddingRight: 44 }}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        style={{
          position: 'absolute',
          right: 12,
          top: '50%',
          transform: 'translateY(-50%)',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 4,
          color: INK_SUB,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        {show ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        ) : (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}

export const GoogleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

/* ─── Form helpers ───────────────────────────────────────────────────────── */
export function Divider({ label }: { label?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 0' }}>
      <div style={{ flex: 1, height: 1, background: BORDER }} />
      {label && (
        <span
          style={{ fontSize: 11, color: INK_SUB, fontWeight: 500, letterSpacing: '0.04em', textTransform: 'uppercase' }}
        >
          {label}
        </span>
      )}
      <div style={{ flex: 1, height: 1, background: BORDER }} />
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '10px 14px',
        background: '#FEF2F2',
        border: '1px solid #FECACA',
        borderRadius: 6,
        fontSize: 13,
        color: '#B91C1C',
        lineHeight: 1.5,
      }}
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden>
        <circle cx="8" cy="8" r="7" stroke="#F87171" strokeWidth="1.5" />
        <path d="M8 5v3.5M8 10.5v.5" stroke="#F87171" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {message}
    </div>
  );
}

export function InfoBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '10px 14px',
        background: '#F0FDF4',
        border: '1px solid #BBF7D0',
        borderRadius: 6,
        fontSize: 13,
        color: '#15803D',
        lineHeight: 1.5,
        marginBottom: 20,
      }}
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden>
        <circle cx="8" cy="8" r="7" stroke="#4ADE80" strokeWidth="1.5" />
        <path d="M5 8.5l2 2 4-4" stroke="#4ADE80" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {message}
    </div>
  );
}

/* ─── Left panel ─────────────────────────────────────────────────────────── */

const FEATURES = [
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden>
        <path d="M3 10h14M10 3l7 7-7 7" stroke={BRAND} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
    title: 'Write once. Deliver everywhere.',
    desc: 'Format once, send natively across Slack, Telegram, Discord, WhatsApp, Teams, and more simultaneously.',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden>
        <circle cx="10" cy="10" r="7" stroke={BRAND} strokeWidth="1.6" />
        <path d="M7 10l2 2 4-4" stroke={BRAND} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
    title: 'Track every confirmation.',
    desc: "See who's read it and who hasn't. Real-time delivery status and acknowledgement tracking per partner.",
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden>
        <path d="M10 3v2M10 15v2M3 10h2M15 10h2" stroke={BRAND} strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="10" r="4" stroke={BRAND} strokeWidth="1.6" />
      </svg>
    ),
    title: "Remind until everyone's done.",
    desc: 'Automated follow-ups on your schedule, stopping the moment a partner acknowledges.',
  },
];

const PLATFORMS = ['Slack', 'Telegram', 'Discord', 'WhatsApp', 'Teams', 'Email'];

function LeftPanel() {
  return (
    <div
      style={{
        flex: 1,
        minHeight: '100vh',
        padding: '56px 64px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Decorative background blobs */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse at 10% 0%, rgba(200,64,0,0.07) 0%, transparent 55%), radial-gradient(ellipse at 90% 100%, rgba(200,64,0,0.05) 0%, transparent 50%)',
        }}
      />
      {/* Subtle dot grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          opacity: 0.35,
          backgroundImage: 'radial-gradient(circle, #C8C4BC 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div style={{ position: 'relative', zIndex: 1 }}>
        <div style={{ marginBottom: 56 }}>
          <AuthLogo size={24} />
        </div>

        <div style={{ marginBottom: 48 }}>
          <h1
            style={{
              fontSize: 32,
              fontWeight: 700,
              lineHeight: 1.25,
              color: INK,
              margin: '0 0 12px',
              letterSpacing: '-0.03em',
              maxWidth: 400,
            }}
          >
            The partner communication platform built for scale.
          </h1>
          <p style={{ fontSize: 15, color: INK_MED, margin: 0, maxWidth: 380, lineHeight: 1.6 }}>
            Write once in plain language. ChannelOps formats it natively for every connected platform and brings every
            reply back to one place.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          {FEATURES.map((f) => (
            <div key={f.title} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <div
                style={{
                  flexShrink: 0,
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: '#FEF0E6',
                  border: '1px solid #F9C4A0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {f.icon}
              </div>
              <div>
                <p style={{ fontSize: 14, fontWeight: 600, color: INK, margin: '0 0 3px' }}>{f.title}</p>
                <p style={{ fontSize: 13, color: INK_MED, margin: 0, lineHeight: 1.55 }}>{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ position: 'relative', zIndex: 1 }}>
        <p
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: INK_SUB,
            margin: '0 0 12px',
          }}
        >
          Connects to
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
          {PLATFORMS.map((p) => (
            <span key={p} style={{ fontSize: 12, color: INK_MED, fontWeight: 500 }}>
              {p}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Page shell ─────────────────────────────────────────────────────────── */

export function AuthPage({ children, cardWidth = 400 }: { children: ReactNode; cardWidth?: number }) {
  return (
    <>
      <style>{`
        @media (max-width: 860px) {
          .auth-left        { display: none !important; }
          .auth-right       { padding: 24px 16px !important; width: 100% !important; border-left: none !important; }
          .auth-mobile-logo { display: block !important; }
        }
      `}</style>
      <div style={{ display: 'flex', minHeight: '100vh', background: '#F7F6F3' }}>
        {/* Left marketing panel — hidden on mobile */}
        <div className="auth-left">
          <LeftPanel />
        </div>

        {/* Right form panel */}
        <div
          className="auth-right"
          style={{
            width: 520,
            flexShrink: 0,
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '40px 48px',
            borderLeft: `1px solid ${BORDER}`,
            background: '#fff',
          }}
        >
          <div style={{ width: '100%', maxWidth: cardWidth }}>
            {/* Logo shown only on mobile (left panel hidden) */}
            <div className="auth-mobile-logo" style={{ display: 'none', marginBottom: 28 }}>
              <AuthLogo />
            </div>
            {children}
          </div>
        </div>
      </div>
    </>
  );
}
