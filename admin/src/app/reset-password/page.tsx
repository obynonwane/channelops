'use client';

import { Suspense } from 'react';
import { AuthShell, Banner, FormField, TextBox } from '@/components/ui';
import { useTokenForm } from '@/components/use-token-form';
import { ConfirmPasswordSubmit } from '../../components/ConfirmPasswordSubmit';

const TEXTS = {
  noToken: 'No reset token found in this link.',
  invalid: 'Invalid or expired reset link.',
  failed: 'Reset failed.',
};

function ResetForm() {
  const f = useTokenForm('reset', TEXTS);
  const { info, loadError, done, error, submitting, passwordRef, password, setPassword, confirm, setConfirm } = f;

  return (
    <AuthShell subtitle="Reset password">
      {loadError ? (
        <>
          <Banner tone="bad">{loadError}</Banner>
          <a href="/forgot-password" className="ui-auth-link">
            Request a new reset link
          </a>
        </>
      ) : !info ? (
        <p className="ui-sub">Verifying reset link…</p>
      ) : done ? (
        <Banner tone="good">Password updated. Redirecting you to sign in…</Banner>
      ) : (
        <form className="ui-auth-stack" onSubmit={(e) => void f.handleSubmit(e)}>
          <div className="ui-auth-who">
            <strong>{info.name}</strong>
            <span className="ui-sub">{info.email}</span>
          </div>
          <FormField label="New password" hint="At least 12 characters">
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
            label="Confirm new password"
            confirm={confirm}
            onConfirm={setConfirm}
            error={error}
            submitting={submitting}
            idleText="Set new password"
            busyText="Saving…"
          />
          <a href="/login" className="ui-auth-link">
            Back to sign in
          </a>
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthShell subtitle="Reset password">
          <p className="ui-sub">Loading…</p>
        </AuthShell>
      }
    >
      <ResetForm />
    </Suspense>
  );
}
