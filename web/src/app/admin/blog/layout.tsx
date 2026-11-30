'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

const BG = '#F7F6F3';
const BORDER = '#E0DDD7';
const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const ACCENT = '#C84000';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

function getToken() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('admin_token');
}

export default function AdminBlogLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginOtp, setLoginOtp] = useState('');
  const [loginStep, setLoginStep] = useState<'credentials' | 'otp'>('credentials');
  const [pendingToken, setPendingToken] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setChecking(false);
      return;
    }
    fetch(`${API_URL}/api/blog/admin/posts?limit=1`, {
      headers: { 'x-admin-token': token },
    })
      .then((r) => {
        setAuthed(r.ok);
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, []);

  async function handleCredentials(e: React.FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    try {
      const r = await fetch(`${API_URL}/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = (await r.json()) as { pendingToken?: string; error?: string };
      if (!r.ok) {
        setLoginError(data.error ?? 'Invalid credentials');
        setLoginLoading(false);
        return;
      }
      setPendingToken(data.pendingToken ?? '');
      setLoginStep('otp');
    } catch {
      setLoginError('Network error');
    }
    setLoginLoading(false);
  }

  async function handleOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    try {
      const r = await fetch(`${API_URL}/admin/auth/otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pendingToken, otp: loginOtp }),
      });
      const data = (await r.json()) as { token?: string; error?: string };
      if (!r.ok) {
        setLoginError(data.error ?? 'Invalid OTP');
        setLoginLoading(false);
        return;
      }
      localStorage.setItem('admin_token', data.token ?? '');
      setAuthed(true);
    } catch {
      setLoginError('Network error');
    }
    setLoginLoading(false);
  }

  function handleLogout() {
    localStorage.removeItem('admin_token');
    setAuthed(false);
    setLoginStep('credentials');
  }

  if (checking) {
    return (
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: BG }}
      >
        <span style={{ color: SUB, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 14 }}>Checking session…</span>
      </div>
    );
  }

  if (!authed) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: BG,
          fontFamily: 'Inter, system-ui, sans-serif',
        }}
      >
        <div style={{ width: '100%', maxWidth: 380, padding: 24 }}>
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <Link href="/" style={{ textDecoration: 'none', color: INK, fontWeight: 700, fontSize: 18 }}>
              ChannelOps
            </Link>
            <p style={{ color: SUB, fontSize: 14, margin: '8px 0 0' }}>Blog admin</p>
          </div>
          <div style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 10, padding: 28 }}>
            {loginStep === 'credentials' ? (
              <form onSubmit={handleCredentials}>
                <h2 style={{ fontSize: 16, fontWeight: 600, color: INK, margin: '0 0 20px' }}>Sign in to admin</h2>
                {loginError && (
                  <p
                    style={{
                      fontSize: 13,
                      color: '#DC2626',
                      margin: '0 0 14px',
                      padding: '10px 12px',
                      background: '#FEF2F2',
                      borderRadius: 6,
                    }}
                  >
                    {loginError}
                  </p>
                )}
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: MED, marginBottom: 6 }}>
                  Email
                </label>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  required
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: `1px solid ${BORDER}`,
                    borderRadius: 6,
                    fontSize: 14,
                    color: INK,
                    background: '#fff',
                    boxSizing: 'border-box',
                    marginBottom: 14,
                  }}
                />
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: MED, marginBottom: 6 }}>
                  Password
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: `1px solid ${BORDER}`,
                    borderRadius: 6,
                    fontSize: 14,
                    color: INK,
                    background: '#fff',
                    boxSizing: 'border-box',
                    marginBottom: 20,
                  }}
                />
                <button
                  type="submit"
                  disabled={loginLoading}
                  style={{
                    width: '100%',
                    padding: '11px',
                    background: ACCENT,
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: loginLoading ? 'wait' : 'pointer',
                  }}
                >
                  {loginLoading ? 'Signing in…' : 'Continue →'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleOtp}>
                <h2 style={{ fontSize: 16, fontWeight: 600, color: INK, margin: '0 0 8px' }}>Enter your OTP</h2>
                <p style={{ fontSize: 13, color: SUB, margin: '0 0 20px' }}>We sent a one-time code to {loginEmail}.</p>
                {loginError && (
                  <p
                    style={{
                      fontSize: 13,
                      color: '#DC2626',
                      margin: '0 0 14px',
                      padding: '10px 12px',
                      background: '#FEF2F2',
                      borderRadius: 6,
                    }}
                  >
                    {loginError}
                  </p>
                )}
                <input
                  type="text"
                  value={loginOtp}
                  onChange={(e) => setLoginOtp(e.target.value)}
                  required
                  autoFocus
                  maxLength={8}
                  placeholder="123456"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: `1px solid ${BORDER}`,
                    borderRadius: 6,
                    fontSize: 20,
                    letterSpacing: '0.15em',
                    textAlign: 'center',
                    color: INK,
                    background: '#fff',
                    boxSizing: 'border-box',
                    marginBottom: 20,
                  }}
                />
                <button
                  type="submit"
                  disabled={loginLoading}
                  style={{
                    width: '100%',
                    padding: '11px',
                    background: ACCENT,
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: loginLoading ? 'wait' : 'pointer',
                  }}
                >
                  {loginLoading ? 'Verifying…' : 'Sign in →'}
                </button>
                <button
                  type="button"
                  onClick={() => setLoginStep('credentials')}
                  style={{
                    width: '100%',
                    marginTop: 8,
                    padding: '11px',
                    background: 'transparent',
                    color: SUB,
                    border: `1px solid ${BORDER}`,
                    borderRadius: 6,
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  Back
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: BG, fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Top nav */}
      <nav
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          background: 'rgba(247,246,243,0.95)',
          backdropFilter: 'blur(10px)',
          borderBottom: `1px solid ${BORDER}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 32px',
          height: 56,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <Link
            href="/"
            style={{ fontWeight: 700, fontSize: 15, color: INK, textDecoration: 'none', letterSpacing: '-0.02em' }}
          >
            ChannelOps
          </Link>
          <span style={{ color: BORDER }}>›</span>
          <Link
            href="/admin/blog"
            style={{
              fontSize: 14,
              fontWeight: 500,
              color: pathname === '/admin/blog' ? ACCENT : MED,
              textDecoration: 'none',
            }}
          >
            Blog
          </Link>
          {pathname !== '/admin/blog' && (
            <>
              <span style={{ color: BORDER }}>›</span>
              <span style={{ fontSize: 14, color: SUB }}>{pathname.includes('/new') ? 'New post' : 'Edit post'}</span>
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Link href="/blog" target="_blank" style={{ fontSize: 13, color: SUB, textDecoration: 'none' }}>
            View blog ↗
          </Link>
          <button
            onClick={handleLogout}
            style={{
              fontSize: 13,
              color: SUB,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '6px 10px',
              borderRadius: 5,
            }}
          >
            Sign out
          </button>
          <Link
            href="/admin/blog/new"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: '#fff',
              background: ACCENT,
              padding: '8px 16px',
              borderRadius: 5,
              textDecoration: 'none',
            }}
          >
            + New post
          </Link>
        </div>
      </nav>

      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 24px' }}>{children}</main>
    </div>
  );
}
