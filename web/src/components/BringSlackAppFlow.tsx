'use client';

import { useState } from 'react';
import ActionRow from './ActionRow';
import { StepApp, StepSetup } from './BringSlackAppSteps';
import type { SlackAppSetup } from '../lib/bring-slack-app-api';

/** Moves a Slack app that already works elsewhere into ChannelOps: its keys, then its Slack settings, then the install. */
export default function BringSlackAppFlow({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<SlackAppSetup | null>(null);

  function close() {
    if (setup) onDone();
    setOpen(false);
    setSetup(null);
  }

  if (!open) return <ActionRow onClick={() => setOpen(true)}>Move a Slack app you already use here</ActionRow>;

  return (
    <div
      className="rounded-xl p-4 space-y-4"
      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
    >
      <div>
        <p className="text-sm font-semibold">Move a Slack app you already use here</p>
        <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
          {setup ? 'Steps 2 and 3 of 4 · Set it up in Slack, then install' : 'Step 1 of 4 · The app'}. Then you choose
          the channels.
        </p>
      </div>
      {setup ? <StepSetup setup={setup} /> : <StepApp onSaved={setSetup} />}
      <button
        type="button"
        className="text-sm underline"
        style={{ color: 'var(--color-text-secondary)' }}
        onClick={close}
      >
        {setup ? 'Close' : 'Cancel'}
      </button>
    </div>
  );
}
