'use client';

import { useState } from 'react';
import { AuthShell, Banner, Btn, FormField, TextBox } from '@/components/ui';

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
      // Show done whatever the API answers, so the page never reveals which emails are admin accounts.
      setDone(true);
    } catch {
      setError('Network error — check your connection.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell subtitle="Password recovery">
      {done ? (
        <Banner tone="good">
          If that email belongs to an active admin account, a reset link is on its way. Check your inbox.
        </Banner>
      ) : (
        <form className="ui-auth-stack" onSubmit={(e) => void handleSubmit(e)}>
          <p className="ui-sub" style={{ margin: 0 }}>
            Enter your admin email address and we will send you a link to reset your password.
          </p>
          <FormField label="Email">
            <TextBox
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
            />
          </FormField>
          {error && <p className="ui-note ui-err">{error}</p>}
          <Btn type="submit" className="ui-btn-block" disabled={loading}>
            {loading ? 'Sending…' : 'Send reset link'}
          </Btn>
        </form>
      )}
      <a href="/login" className="ui-auth-link">
        Back to sign in
      </a>
    </AuthShell>
  );
}
