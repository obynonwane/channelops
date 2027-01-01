'use client';

import { useState, useRef } from 'react';
import { AuthShell, Btn, FormField, TextBox } from '@/components/ui';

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
    <AuthShell subtitle={step === 'otp' ? `Code sent to ${email}` : 'Internal platform management'}>
      {step === 'credentials' ? (
        <form className="ui-auth-stack" onSubmit={(e) => void handleCredentials(e)}>
          <FormField label="Email" hint="Leave blank to use the shared password">
            <TextBox
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
              autoComplete="email"
              placeholder="you@company.com"
            />
          </FormField>
          <FormField label="Password">
            <TextBox
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </FormField>
          {error && <p className="ui-note ui-err">{error}</p>}
          <Btn type="submit" className="ui-btn-block" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Btn>
          {email.trim() && (
            <a href="/forgot-password" className="ui-auth-link" style={{ margin: 0 }}>
              Forgot password?
            </a>
          )}
        </form>
      ) : (
        <form className="ui-auth-stack" onSubmit={(e) => void handleOtp(e)}>
          <p className="ui-sub" style={{ margin: 0 }}>
            Enter the 6-digit code sent to your email. It expires in 10 minutes.
          </p>
          <FormField label="Verification code">
            <TextBox
              ref={codeRef}
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              placeholder="000000"
              className="ui-code"
            />
          </FormField>
          {error && <p className="ui-note ui-err">{error}</p>}
          <Btn type="submit" className="ui-btn-block" disabled={loading || code.length !== 6}>
            {loading ? 'Verifying…' : 'Verify'}
          </Btn>
          <Btn
            variant="secondary"
            className="ui-btn-block"
            onClick={() => {
              setStep('credentials');
              setCode('');
              setError('');
            }}
          >
            Back
          </Btn>
        </form>
      )}
    </AuthShell>
  );
}
