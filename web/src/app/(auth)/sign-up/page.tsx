'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { auth } from '../../../lib/api';
import { AuthPage, SocialButton, GoogleIcon, MicrosoftIcon, Divider, ErrorBanner } from '../../../components/AuthShell';

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await auth.signUp(name, email, password);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign up failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage>
      <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 4px' }}>Create your workspace</h1>
      <p style={{ fontSize: 14, color: '#475569', margin: '0 0 28px' }}>Connect your first channel in under three minutes.</p>

      <div style={{ display: 'flex', gap: 10, marginBottom: 4 }}>
        <SocialButton provider="google"           label="Google"    icon={<GoogleIcon/>}/>
        <SocialButton provider="microsoftEntraId" label="Microsoft" icon={<MicrosoftIcon/>}/>
      </div>

      <Divider label="or"/>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>Your name</label>
          <input type="text" required value={name} onChange={e => setName(e.target.value)} className="input" placeholder="Ada Lovelace" autoComplete="name"/>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>Work email</label>
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="input" placeholder="ada@company.com" autoComplete="email"/>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>Password</label>
          <input type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} className="input" placeholder="At least 8 characters" autoComplete="new-password"/>
        </div>

        <ErrorBanner message={error}/>

        <button type="submit" disabled={loading} className="btn btn-primary" style={{ justifyContent: 'center', padding: '11px 16px', marginTop: 4, fontSize: 14, borderRadius: 8 }}>
          {loading ? 'Creating workspace…' : 'Create workspace →'}
        </button>
      </form>

      <p style={{ textAlign: 'center', fontSize: 13, color: '#475569', marginTop: 24 }}>
        Already have an account?{' '}
        <Link href="/sign-in" style={{ color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 600 }}>
          Sign in
        </Link>
      </p>
    </AuthPage>
  );
}
