'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Pill, type Tone } from '@/components/ui';

type State = 'healthy' | 'paused' | 'unused' | 'unknown';

const WORDS: Record<State, { text: string; tone: Tone }> = {
  healthy: { text: 'Healthy', tone: 'good' },
  paused: { text: 'Paused', tone: 'bad' },
  unused: { text: 'Not used', tone: 'idle' },
  unknown: { text: 'Could not be checked', tone: 'idle' },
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

  const shown = state ? WORDS[state] : { text: 'Checking…', tone: 'idle' as Tone };
  return (
    <div style={{ fontSize: 13.5 }}>
      <Pill tone={shown.tone}>{shown.text}</Pill>
      {state === 'paused' && <span className="ui-sub"> Switch it back on in the AWS console.</span>}
    </div>
  );
}
