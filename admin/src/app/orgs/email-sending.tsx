'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';

type State = 'healthy' | 'paused' | 'unused' | 'unknown';

const WORDS: Record<State, { text: string; color: string }> = {
  healthy: { text: 'Healthy', color: '#1a7f37' },
  paused: { text: 'Paused. Switch it back on in the AWS console.', color: '#C84000' },
  unused: { text: 'Not used', color: '#555' },
  unknown: { text: 'Could not be checked', color: '#555' },
};

/** Read-only: pausing and resuming an organisation's sending is done in the AWS console. */
export function OrgEmailSending({ orgId }: { orgId: string }) {
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let current = true;
    setState(null);
    adminFetch<{ state: State }>(`/admin/orgs/${orgId}/email-sending`)
      .then((answer) => current && setState(answer.state))
      .catch(() => current && setState('unknown'));
    return () => {
      current = false;
    };
  }, [orgId]);

  const shown = state ? WORDS[state] : { text: 'Checking…', color: '#aaa' };
  return (
    <div style={{ marginBottom: '0.75rem', fontSize: 12 }}>
      <span style={{ fontWeight: 600, color: '#555' }}>Email sending: </span>
      <span style={{ color: shown.color }}>{shown.text}</span>
    </div>
  );
}
