'use client';

import { useEffect, useState } from 'react';
import { SlackInstallStatus } from '../../components/SlackInstallStatus';
import { slackInstallLink } from '../../lib/api';

type State = 'opening' | 'expired' | 'unavailable';

export default function SlackInstallPage() {
  const [state, setState] = useState<State>('opening');

  useEffect(() => {
    const secret = window.location.hash.slice(1);
    if (!secret) {
      setState('expired');
      return;
    }
    slackInstallLink
      .open(secret)
      .then((r) => {
        if ('url' in r) {
          window.location.assign(r.url);
          return;
        }
        if (r.status === 404 || r.status === 400) {
          window.history.replaceState(null, '', window.location.pathname);
          setState('expired');
        } else setState('unavailable');
      })
      .catch(() => setState('unavailable'));
  }, []);

  if (state === 'opening') {
    return (
      <SlackInstallStatus tone="wait" title="Taking you to Slack">
        <p>One moment. Slack will ask you to approve the app.</p>
      </SlackInstallStatus>
    );
  }
  if (state === 'unavailable') {
    return (
      <SlackInstallStatus tone="problem" title="We could not open this link">
        <p>Something went wrong on our side. Your link is still good, so try again in a few minutes.</p>
        <button
          className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      </SlackInstallStatus>
    );
  }
  return (
    <SlackInstallStatus tone="problem" title="This link no longer works">
      <p>It has already been used, was cancelled, is older than 7 days, or was copied incompletely.</p>
      <p>Ask the person who sent it to make a new one.</p>
    </SlackInstallStatus>
  );
}
