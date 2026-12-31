'use client';

import { useState, useRef } from 'react';

const INPUT: React.CSSProperties = {
  display: 'block',
  width: '100%',
  padding: '0.6rem 0.75rem',
  border: '1px solid #D1CEC9',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
  marginTop: 6,
};

const BTN: React.CSSProperties = {
  width: '100%',
  padding: '0.65rem',
  background: '#C84000',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 14,
  fontWeight: 700,
  letterSpacing: '-0.01em',
};

export default function LoginPage() {
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pendingToken, setPendingToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  async function handleCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    let leaving = false;
    try {
      const body = email.trim() ? { email: email.trim(), password } : { password };
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string; step?: string; pendingToken?: string };
      if (!res.ok) {
        setError(data.error ?? 'Login failed');
        return;
      }

      if (data.step === 'verify' && data.pendingToken) {
        setPendingToken(data.pendingToken);
        setStep('otp');
        setTimeout(() => codeRef.current?.focus(), 50);
      } else {
        leaving = true;
        window.location.assign('/orgs');
      }
    } catch {
      setError('Network error — check your connection');
    } finally {
      if (!leaving) setLoading(false);
    }
  }

  async function handleOtp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    let leaving = false;
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pendingToken, code: code.trim() }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Invalid code');
        return;
      }
      leaving = true;
      window.location.assign('/orgs');
    } catch {
      setError('Network error — check your connection');
    } finally {
      if (!leaving) setLoading(false);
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
      }}
    >
      <div
        style={{
          background: '#fff',
          border: '1px solid #E5E3DF',
          borderRadius: 10,
          padding: '2.5rem',
          width: 380,
          boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
        }}
      >
        <div style={{ marginBottom: '1.75rem' }}>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#C84000', letterSpacing: '-0.02em', marginBottom: 4 }}>
            ChannelOps Admin
          </div>
          <div style={{ fontSize: 13, color: '#888' }}>
            {step === 'otp' ? `Code sent to ${email}` : 'Internal platform management'}
          </div>
        </div>

        {step === 'credentials' ? (
          <form onSubmit={(e) => void handleCredentials(e)}>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>
                Email
                <span style={{ fontWeight: 400, color: '#999', marginLeft: 6 }}>(leave blank for shared password)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
                autoComplete="email"
                placeholder="you@company.com"
                style={INPUT}
              />
            </div>
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                style={INPUT}
              />
            </div>
            {error && <p style={{ color: '#C84000', fontSize: 13, margin: '0 0 1rem', lineHeight: 1.4 }}>{error}</p>}
            <button
              type="submit"
              disabled={loading}
              style={{ ...BTN, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1 }}
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
            {email.trim() && (
              <div style={{ marginTop: '0.75rem', textAlign: 'center' }}>
                <a href="/forgot-password" style={{ fontSize: 12, color: '#888', textDecoration: 'none' }}>
                  Forgot password?
                </a>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={(e) => void handleOtp(e)}>
            <p style={{ fontSize: 13, color: '#555', marginTop: 0 }}>
              Enter the 6-digit code sent to your email. It expires in 10 minutes.
            </p>
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>
                Verification code
              </label>
              <input
                ref={codeRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                placeholder="000000"
                style={{ ...INPUT, fontSize: 24, fontWeight: 700, letterSpacing: '0.3em', textAlign: 'center' }}
              />
            </div>
            {error && <p style={{ color: '#C84000', fontSize: 13, margin: '0 0 1rem', lineHeight: 1.4 }}>{error}</p>}
            <button
              type="submit"
              disabled={loading || code.length !== 6}
              style={{
                ...BTN,
                cursor: loading || code.length !== 6 ? 'not-allowed' : 'pointer',
                opacity: loading || code.length !== 6 ? 0.7 : 1,
              }}
            >
              {loading ? 'Verifying…' : 'Verify'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('credentials');
                setCode('');
                setError('');
              }}
              style={{
                marginTop: '0.75rem',
                width: '100%',
                padding: '0.5rem',
                background: 'none',
                border: '1px solid #D1CEC9',
                borderRadius: 6,
                fontSize: 13,
                color: '#666',
                cursor: 'pointer',
              }}
            >
              Back
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
