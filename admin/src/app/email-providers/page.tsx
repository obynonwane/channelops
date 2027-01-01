'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Btn, Card, EmptyState, Note, PageHead, Pill, ReasonField, SettingsSection, Table } from '@/components/ui';
import { Result, errorText, useChange, whyOff } from '../credit-settings/shared';

type Provider = { name: string; active: boolean; configured: boolean };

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
  const blocked = busy || !reason.trim() || !canChange || !provider.configured;
  return (
    <tr className="ui-tr">
      <td style={{ fontWeight: 600 }}>{provider.name}</td>
      <td>{provider.active && <Pill tone="good">Used for new domains</Pill>}</td>
      <td>
        {provider.configured ? <Pill tone="good">Set up</Pill> : <Pill tone="warn">Not set up: add its key first</Pill>}
      </td>
      <td style={{ textAlign: 'right' }}>
        {!provider.active && (
          <Btn
            variant="secondary"
            small
            disabled={blocked}
            title={
              provider.configured
                ? whyOff({ busy, allowed: canChange, ready: !!reason.trim() })
                : 'Set this provider up first.'
            }
            onClick={() => void send('PUT', '/admin/email-providers/active', { provider: provider.name, reason })}
          >
            Use for new domains
          </Btn>
        )}
        <Result message={message} />
      </td>
    </tr>
  );
}

function ProviderTable(props: {
  providers: Provider[];
  reason: string;
  canChange: boolean;
  onDone: () => Promise<void>;
}) {
  const { providers, reason, canChange, onDone } = props;
  return (
    <Table headers={['Provider', 'New domains', 'Status', '']}>
      {providers.map((p) => (
        <ProviderRow key={p.name} provider={p} reason={reason} canChange={canChange} onDone={onDone} />
      ))}
    </Table>
  );
}

export default function EmailProvidersPage() {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setProviders((await adminFetch<{ providers: Provider[] }>('/admin/email-providers')).providers);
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
      <PageHead title="Email providers">
        The email company that new sending domains are registered with, and that sends platform email such as invites. A
        domain that already exists stays with the company that holds it, so changing this moves nothing. Every change is
        recorded in the audit log.
        {!superAdmin && ' Only a super admin can change this.'}
      </PageHead>
      {error && <Note message={{ ok: false, text: error }} />}
      {providers && providers.length === 0 && (
        <Card>
          <EmptyState title="No email provider is set up">
            Add a provider key to this server to choose one here.
          </EmptyState>
        </Card>
      )}
      {providers && providers.length > 0 && (
        <SettingsSection
          title="Providers"
          description="A provider can be chosen only when its key is set on this server."
        >
          <Card footer={<ReasonField value={reason} onChange={setReason} />}>
            <ProviderTable providers={providers} reason={reason} canChange={superAdmin} onDone={load} />
          </Card>
        </SettingsSection>
      )}
    </div>
  );
}
