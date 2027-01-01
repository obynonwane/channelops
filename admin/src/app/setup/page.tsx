'use client';

import { Suspense } from 'react';
import { AuthShell, Banner, FormField, Pill, TextBox } from '@/components/ui';
import { useTokenForm } from '@/components/use-token-form';
import { ConfirmPasswordSubmit } from '../../components/ConfirmPasswordSubmit';

const TEXTS = {
  noToken: 'No invite token found in this link.',
  invalid: 'Invalid or expired invite link.',
  failed: 'Setup failed.',
};

function SetupForm() {
  const f = useTokenForm('setup', TEXTS);
  const { info, loadError, done, error, submitting, passwordRef, password, setPassword, confirm, setConfirm } = f;

  const roleLabel: Record<string, string> = {
    super_admin: 'Super Admin',
    support: 'Support',
    growth: 'Growth',
  };

  return (
    <AuthShell subtitle="Account setup">
      {loadError ? (
        <>
          <Banner tone="bad">{loadError}</Banner>
          <a href="/login" className="ui-auth-link">
            Back to sign in
          </a>
        </>
      ) : !info ? (
        <p className="ui-sub">Verifying your invite link…</p>
      ) : done ? (
        <Banner tone="good">Account ready. Redirecting you to sign in…</Banner>
      ) : (
        <form className="ui-auth-stack" onSubmit={(e) => void f.handleSubmit(e)}>
          <div className="ui-auth-who">
            <strong>{info.name}</strong>
            <span className="ui-sub">{info.email}</span>
            <Pill tone="warn">{roleLabel[info.role] ?? info.role}</Pill>
          </div>
          <FormField label="Choose a password" hint="At least 12 characters">
            <TextBox
              ref={passwordRef}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
            />
          </FormField>
          <ConfirmPasswordSubmit
            label="Confirm password"
            confirm={confirm}
            onConfirm={setConfirm}
            error={error}
            submitting={submitting}
            idleText="Set up account"
            busyText="Setting up…"
          />
        </form>
      )}
    </AuthShell>
  );
}

export default function SetupPage() {
  return (
    <Suspense
      fallback={
        <AuthShell subtitle="Account setup">
          <p className="ui-sub">Loading…</p>
        </AuthShell>
      }
    >
      <SetupForm />
    </Suspense>
  );
}
