'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { auth } from '../../../lib/api';
import {
  AuthPage,
  SocialButton,
  GoogleIcon,
  MicrosoftIcon,
  Divider,
  ErrorBanner,
  InfoBanner,
  PasswordInput,
} from '../../../components/AuthShell';

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    params.get('error') === 'saml_invalid'
      ? 'SAML sign-in failed. Check your SSO configuration.'
      : params.get('error') === 'org_mismatch'
        ? 'This account belongs to a different workspace.'
        : params.get('error') === 'sso_only'
          ? 'This workspace requires sign-in via SSO. Use the buttons above.'
          : '',
  );
  const [info] = useState(
    params.get('reset') === '1'
      ? 'Password updated. Sign in with your new password.'
      : params.get('invited') === '1'
        ? 'Account created. Sign in to get started.'
        : '',
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await auth.signIn(email, password);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage>
      <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 4px' }}>
        Sign in to ChannelOps
      </h1>
      <p style={{ fontSize: 14, color: '#475569', margin: '0 0 28px' }}>Welcome back. Please sign in to continue.</p>

      <InfoBanner message={info} />

      <div style={{ display: 'flex', gap: 10, marginBottom: 4 }}>
        <SocialButton provider="google" label="Google" icon={<GoogleIcon />} />
        <SocialButton provider="microsoftEntraId" label="Microsoft" icon={<MicrosoftIcon />} />
      </div>

      <Divider label="or" />

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>
            Email address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input"
            placeholder="ada@company.com"
            autoComplete="email"
          />
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: '#0F172A' }}>Password</label>
            <Link href="/forgot-password" style={{ fontSize: 12, color: '#475569', textDecoration: 'none' }}>
              Forgot password?
            </Link>
          </div>
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </div>

        <ErrorBanner message={error} />

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary"
          style={{ justifyContent: 'center', padding: '11px 16px', marginTop: 4, fontSize: 14, borderRadius: 8 }}
        >
          {loading ? 'Signing in…' : 'Sign in →'}
        </button>
      </form>

      <p style={{ textAlign: 'center', fontSize: 13, color: '#475569', marginTop: 24 }}>
        Don't have an account?{' '}
        <Link href="/sign-up" style={{ color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 600 }}>
          Sign up
        </Link>
      </p>

      <p style={{ textAlign: 'center', fontSize: 13, color: '#94A3B8', marginTop: 12 }}>
        <Link href="/sso" style={{ color: '#475569', textDecoration: 'none' }}>
          Sign in with SSO →
        </Link>
      </p>
    </AuthPage>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}
