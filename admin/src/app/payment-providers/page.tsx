'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Result, Section, button, errorText, input, useChange } from '../credit-settings/shared';

type Provider = { name: string; active: boolean; enabled: boolean; subscriptions: number };

type Send = ReturnType<typeof useChange>['send'];
type ActionProps = { provider: Provider; reason: string; disabled: boolean; send: Send };

const dim = (off: boolean) => ({ opacity: off ? 0.5 : 1 });

function SwitchOnButton({ provider, reason, disabled, send }: ActionProps) {
  return (
    <button
      style={{ ...button, ...dim(disabled) }}
      disabled={disabled}
      onClick={() => void send('PUT', `/admin/payment-providers/${provider.name}/enabled`, { enabled: true, reason })}
    >
      Switch on
    </button>
  );
}

function SwitchOffControls({ provider, reason, disabled, send }: ActionProps) {
  const [understood, setUnderstood] = useState(false);
  const needsConfirm = provider.subscriptions > 0;
  const offBlocked = disabled || (needsConfirm && !understood);
  return (
    <>
      <button
        style={{ ...button, ...dim(disabled) }}
        disabled={disabled}
        onClick={() => void send('PUT', '/admin/payment-providers/active', { provider: provider.name, reason })}
      >
        Use for new payments
      </button>
      {needsConfirm && (
        <label style={{ fontSize: 12 }}>
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> I know{' '}
          {provider.subscriptions} subscription{provider.subscriptions === 1 ? '' : 's'} will fail to renew
        </label>
      )}
      <button
        style={{ ...button, background: '#6B7280', ...dim(offBlocked) }}
        disabled={offBlocked}
        onClick={() =>
          void send('PUT', `/admin/payment-providers/${provider.name}/enabled`, {
            enabled: false,
            reason,
            ...(needsConfirm && { confirmSubscriptions: provider.subscriptions }),
          })
        }
      >
        Switch off
      </button>
    </>
  );
}

function ProviderActions(props: ActionProps) {
  if (!props.provider.enabled) return <SwitchOnButton {...props} />;
  return props.provider.active ? null : <SwitchOffControls {...props} />;
}

function ProviderRow({
  provider,
  reason,
  canChange,
  onDone,
}: {
  provider: Provider;
  reason: string;
  canChange: boolean;
  onDone: () => Promise<void>;
}) {
  const { send, busy, message } = useChange(onDone);
  const disabled = busy || !reason.trim() || !canChange;

  return (
    <tr style={{ borderTop: '1px solid #E5E3DF' }}>
      <td style={{ padding: '8px 4px', fontWeight: 600 }}>{provider.name}</td>
      <td style={{ padding: '8px 4px' }}>{provider.active ? 'Used for new payments' : ''}</td>
      <td style={{ padding: '8px 4px' }}>{provider.enabled ? 'On' : 'Switched off'}</td>
      <td style={{ padding: '8px 4px' }}>{provider.subscriptions}</td>
      <td style={{ padding: '8px 4px' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <ProviderActions provider={provider} reason={reason} disabled={disabled} send={send} />
        </div>
        <Result message={message} />
      </td>
    </tr>
  );
}

export default function PaymentProvidersPage() {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setProviders((await adminFetch<{ providers: Provider[] }>('/admin/payment-providers')).providers);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
    void load();
  }, [load]);

  return (
    <div>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Payment providers</h1>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#6B7280' }}>
        The payment company that takes new payments, and how many subscriptions each one has. A renewal always goes to
        the provider its subscription started with, so two can be live at once. Every change is recorded in the audit
        log.
        {!superAdmin && ' Only a super admin can change these.'}
      </p>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      {providers && providers.length === 0 && (
        <p style={{ fontSize: 13, color: '#6B7280' }}>No payment provider is set up on this server yet.</p>
      )}
      {providers && providers.length > 0 && (
        <Section
          title="Providers"
          hint="Switching off is allowed only for a provider that is not used for new payments."
        >
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600, color: '#555', marginBottom: 12 }}>
            Reason (kept in the audit log)
            <input style={{ ...input, width: 320 }} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#6B7280' }}>
                <th style={{ padding: '4px' }}>Provider</th>
                <th style={{ padding: '4px' }}>New payments</th>
                <th style={{ padding: '4px' }}>Status</th>
                <th style={{ padding: '4px' }}>Subscriptions</th>
                <th style={{ padding: '4px' }}></th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => (
                <ProviderRow key={p.name} provider={p} reason={reason} canChange={superAdmin} onDone={load} />
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </div>
  );
}
