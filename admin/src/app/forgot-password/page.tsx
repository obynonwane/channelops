'use client';

import { useState } from 'react';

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

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? '';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await fetch(`${API_URL}/admin/auth/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      // Always show done — never leak whether the email exists
      setDone(true);
    } catch {
      setError('Network error — check your connection.');
    } finally {
      setLoading(false);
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
          <div style={{ fontSize: 13, color: '#888' }}>Password recovery</div>
        </div>

        {done ? (
          <div>
            <div
              style={{
                fontSize: 14,
                color: '#166534',
                background: '#F0FDF4',
                border: '1px solid #BBF7D0',
                borderRadius: 8,
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
              }}
            >
              If that email belongs to an active admin account, a reset link is on its way. Check your inbox.
            </div>
            <a
              href="/login"
              style={{ display: 'block', textAlign: 'center', fontSize: 13, color: '#888', textDecoration: 'none' }}
            >
              Back to sign in
            </a>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <p style={{ fontSize: 13, color: '#555', margin: '0 0 1.25rem' }}>
              Enter your admin email address and we'll send you a link to reset your password.
            </p>
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>Email</label>
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
                style={INPUT}
              />
            </div>
            {error && <p style={{ color: '#C84000', fontSize: 13, margin: '0 0 1rem', lineHeight: 1.4 }}>{error}</p>}
            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                padding: '0.65rem',
                background: '#C84000',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                fontSize: 14,
                fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.7 : 1,
                letterSpacing: '-0.01em',
              }}
            >
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
            <div style={{ marginTop: '0.75rem', textAlign: 'center' }}>
              <a href="/login" style={{ fontSize: 12, color: '#888', textDecoration: 'none' }}>
                Back to sign in
              </a>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
