'use client';

import { useState } from 'react';
import ActionRow from './ActionRow';
import { Outcome, StepBot, StepChannels, StepConfirm, type Plan } from './BringBotSteps';
import type { BringOutcome, ChatCheck } from '../lib/bring-bot-api';

const TITLES = ['The bot', 'The channels', 'Confirm'];

type Moving = { token: string; botUsername?: string; plan?: Plan; results?: ChatCheck[] };

/** Moves a Telegram bot that already works elsewhere into ChannelOps: look it up, check its channels, then confirm. */
export default function BringBotFlow({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [moving, setMoving] = useState<Moving>({ token: '' });
  const [outcome, setOutcome] = useState<BringOutcome | null>(null);

  function close() {
    if (outcome) onDone();
    setOpen(false);
    setStep(0);
    setMoving({ token: '' });
    setOutcome(null);
  }

  if (!open) return <ActionRow onClick={() => setOpen(true)}>Move a bot you already use here</ActionRow>;
  return (
    <div
      className="rounded-xl p-4 space-y-4"
      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
    >
      <div>
        <p className="text-sm font-semibold">Move a bot you already use here</p>
        <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
          {outcome ? 'All done' : `Step ${step + 1} of 3 · ${TITLES[step]}`}
        </p>
      </div>
      {outcome ? (
        <Outcome outcome={outcome} onClose={close} />
      ) : (
        <>
          {step === 0 && (
            <StepBot onFound={(token, bot) => (setMoving({ token, botUsername: bot.botUsername }), setStep(1))} />
          )}
          {step === 1 && (
            <StepChannels
              token={moving.token}
              onReady={(plan, results) => (setMoving({ ...moving, plan, results }), setStep(2))}
            />
          )}
          {step === 2 && moving.plan && moving.results && (
            <StepConfirm
              token={moving.token}
              botUsername={moving.botUsername ?? ''}
              plan={moving.plan}
              results={moving.results}
              onDone={setOutcome}
            />
          )}
          <button
            type="button"
            className="text-sm underline"
            style={{ color: 'var(--color-text-secondary)' }}
            onClick={close}
          >
            Cancel
          </button>
        </>
      )}
    </div>
  );
}
