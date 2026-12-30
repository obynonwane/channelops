'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Result, Section, button, errorText, input, useChange, whyOff } from '../credit-settings/shared';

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
    <tr style={{ borderTop: '1px solid #E5E3DF' }}>
      <td style={{ padding: '8px 4px', fontWeight: 600 }}>{provider.name}</td>
      <td style={{ padding: '8px 4px' }}>{provider.active ? 'Used for new domains' : ''}</td>
      <td style={{ padding: '8px 4px' }}>{provider.configured ? 'Set up' : 'Not set up: add its key first'}</td>
      <td style={{ padding: '8px 4px' }}>
        {!provider.active && (
          <button
            style={{ ...button, opacity: blocked ? 0.5 : 1 }}
            disabled={blocked}
            title={
              provider.configured
                ? whyOff({ busy, allowed: canChange, ready: !!reason.trim() })
                : 'Set this provider up first.'
            }
            onClick={() => void send('PUT', '/admin/email-providers/active', { provider: provider.name, reason })}
          >
            Use for new domains
          </button>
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
    <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
      <thead>
        <tr style={{ textAlign: 'left', color: '#6B7280' }}>
          <th style={{ padding: '4px' }}>Provider</th>
          <th style={{ padding: '4px' }}>New domains</th>
          <th style={{ padding: '4px' }}>Status</th>
          <th style={{ padding: '4px' }}></th>
        </tr>
      </thead>
      <tbody>
        {providers.map((p) => (
          <ProviderRow key={p.name} provider={p} reason={reason} canChange={canChange} onDone={onDone} />
        ))}
      </tbody>
    </table>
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
    <div>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Email providers</h1>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#6B7280' }}>
        The email company that new sending domains are registered with, and that sends platform email such as invites. A
        domain that already exists stays with the company that holds it, so changing this moves nothing. Every change is
        recorded in the audit log.
        {!superAdmin && ' Only a super admin can change this.'}
      </p>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      {providers && providers.length === 0 && (
        <p style={{ fontSize: 13, color: '#6B7280' }}>No email provider is set up on this server yet.</p>
      )}
      {providers && providers.length > 0 && (
        <Section title="Providers" hint="A provider can be chosen only when its key is set on this server.">
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600, color: '#555', marginBottom: 12 }}>
            Reason (kept in the audit log)
            <input style={{ ...input, width: 320 }} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <ProviderTable providers={providers} reason={reason} canChange={superAdmin} onDone={load} />
        </Section>
      )}
    </div>
  );
}
