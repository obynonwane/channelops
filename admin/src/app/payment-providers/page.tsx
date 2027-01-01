'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Btn, Card, EmptyState, Note, PageHead, Pill, ReasonField, SettingsSection, Table } from '@/components/ui';
import { Result, errorText, useChange } from '../credit-settings/shared';

type Provider = { name: string; active: boolean; enabled: boolean; subscriptions: number };

type Send = ReturnType<typeof useChange>['send'];
type ActionProps = { provider: Provider; reason: string; disabled: boolean; send: Send };

function SwitchOnButton({ provider, reason, disabled, send }: ActionProps) {
  return (
    <Btn
      small
      disabled={disabled}
      onClick={() => void send('PUT', `/admin/payment-providers/${provider.name}/enabled`, { enabled: true, reason })}
    >
      Switch on
    </Btn>
  );
}

function SwitchOffControls({ provider, reason, disabled, send }: ActionProps) {
  const [understood, setUnderstood] = useState(false);
  const needsConfirm = provider.subscriptions > 0;
  const offBlocked = disabled || (needsConfirm && !understood);
  return (
    <>
      <Btn
        small
        disabled={disabled}
        onClick={() => void send('PUT', '/admin/payment-providers/active', { provider: provider.name, reason })}
      >
        Use for new payments
      </Btn>
      {needsConfirm && (
        <label style={{ fontSize: 12 }}>
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> I know{' '}
          {provider.subscriptions} subscription{provider.subscriptions === 1 ? '' : 's'} will fail to renew
        </label>
      )}
      <Btn
        variant="secondary"
        small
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
      </Btn>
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
    <tr className="ui-tr">
      <td style={{ fontWeight: 600 }}>{provider.name}</td>
      <td>{provider.active && <Pill tone="good">Used for new payments</Pill>}</td>
      <td>{provider.enabled ? <Pill tone="good">On</Pill> : <Pill tone="idle">Switched off</Pill>}</td>
      <td className="ui-num">{provider.subscriptions}</td>
      <td>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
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
    <div className="ui-page">
      <PageHead title="Payment providers">
        The payment company that takes new payments, and how many subscriptions each one has. A renewal always goes to
        the provider its subscription started with, so two can be live at once. Every change is recorded in the audit
        log.
        {!superAdmin && ' Only a super admin can change these.'}
      </PageHead>
      {error && <Note message={{ ok: false, text: error }} />}
      {providers && providers.length === 0 && (
        <Card>
          <EmptyState title="No payment provider is set up">
            Add a provider key to this server to choose one here.
          </EmptyState>
        </Card>
      )}
      {providers && providers.length > 0 && (
        <SettingsSection
          title="Providers"
          description="Switching off is allowed only for a provider that is not used for new payments."
        >
          <Card footer={<ReasonField value={reason} onChange={setReason} />}>
            <Table headers={['Provider', 'New payments', 'Status', 'Subscriptions', '']}>
              {providers.map((p) => (
                <ProviderRow key={p.name} provider={p} reason={reason} canChange={superAdmin} onDone={load} />
              ))}
            </Table>
          </Card>
        </SettingsSection>
      )}
    </div>
  );
}
