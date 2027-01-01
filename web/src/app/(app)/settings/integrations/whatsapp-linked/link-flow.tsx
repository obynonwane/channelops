'use client';

import { useState } from 'react';
import { whatsappLinked } from '@/lib/whatsapp-linked-api';
import { RiskNotice } from './risk-notice';
import { PairingStep } from './pairing-step';
import { GroupPicker } from './group-picker';

type Step = 'notice' | 'method' | 'pair' | 'groups' | 'done';
type Props = {
  noticeVersion: string;
  startAt?: 'notice' | 'groups';
  connectionId?: string;
  onClose: () => void;
  onChanged: () => void;
};

const msg = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export default function LinkFlow({
  noticeVersion,
  startAt = 'notice',
  connectionId: existing,
  onClose,
  onChanged,
}: Props) {
  const [step, setStep] = useState<Step>(startAt);
  const [acceptanceId, setAcceptanceId] = useState('');
  const [method, setMethod] = useState<'qr' | 'code'>('qr');
  const [phone, setPhone] = useState('');
  const [connectionId, setConnectionId] = useState(existing ?? '');
  const [added, setAdded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true);
    setError('');
    try {
      setAcceptanceId((await whatsappLinked.acceptRisk(noticeVersion)).acceptanceId);
      setStep('method');
    } catch (err) {
      setError(msg(err, 'Something went wrong. Please try again.'));
    }
    setBusy(false);
  }

  async function start(chosen: 'qr' | 'code') {
    setBusy(true);
    setError('');
    try {
      const res = await whatsappLinked.pair({
        acceptanceId,
        method: chosen,
        ...(chosen === 'code' && { phoneNumber: phone }),
        ...(connectionId && { connectionId }),
      });
      setMethod(chosen);
      setConnectionId(res.connectionId);
      onChanged();
      setStep('pair');
    } catch (err) {
      setError(msg(err, 'Could not start linking. Please try again.'));
    }
    setBusy(false);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,23,42,0.5)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto"
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--color-text)' }}
      >
        {step === 'notice' && <RiskNotice busy={busy} error={error} onCancel={onClose} onAccept={accept} />}
        {step === 'method' && (
          <MethodChoice
            phone={phone}
            onPhone={setPhone}
            busy={busy}
            error={error}
            onChoose={start}
            onCancel={onClose}
          />
        )}
        {step === 'pair' && (
          <PairingStep
            key={`${connectionId}-${method}`}
            connectionId={connectionId}
            method={method}
            onLinked={() => {
              onChanged();
              setStep('groups');
            }}
            onRestart={() => setStep('method')}
          />
        )}
        {step === 'groups' && (
          <GroupPicker
            connectionId={connectionId}
            onSkip={() => {
              onChanged();
              onClose();
            }}
            onDone={(n) => {
              setAdded(n);
              onChanged();
              setStep('done');
            }}
          />
        )}
        {step === 'done' && (
          <>
            <h2 className="text-lg font-bold mb-1">Your phone is linked</h2>
            <p className="text-sm mb-5" style={{ color: 'var(--color-text-secondary)' }}>
              {added === 1 ? 'One group is' : `${added} groups are`} ready. Announcements to them go out slowly, on
              purpose, to keep the number safe.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full primary-btn py-2 rounded-lg text-sm font-semibold text-white"
            >
              Done
            </button>
          </>
        )}
      </div>
    </div>
  );
}

type MethodProps = {
  phone: string;
  onPhone: (v: string) => void;
  busy: boolean;
  error: string;
  onChoose: (m: 'qr' | 'code') => void;
  onCancel: () => void;
};

function MethodChoice({ phone, onPhone, busy, error, onChoose, onCancel }: MethodProps) {
  return (
    <>
      <h2 className="text-lg font-bold mb-1">How do you want to link it?</h2>
      <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
        Choose the way that suits you. You will need the phone in your hand.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => onChoose('qr')}
        className="w-full text-left rounded-xl p-4 mb-3 hover:bg-slate-50 transition-colors disabled:opacity-50"
        style={{ border: '1px solid var(--color-border-strong)' }}
      >
        <span className="block font-semibold text-sm">Scan a code</span>
        <span className="block text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          We show a code on this screen and you scan it with the phone.
        </span>
      </button>
      <div className="rounded-xl p-4 mb-4" style={{ border: '1px solid var(--color-border-strong)' }}>
        <span className="block font-semibold text-sm">Type a code on the phone</span>
        <span className="block text-sm mb-3" style={{ color: 'var(--color-text-secondary)' }}>
          Good when you cannot scan. Give us the phone’s number with its country code.
        </span>
        <div className="flex gap-2">
          <input
            type="tel"
            inputMode="tel"
            autoComplete="off"
            aria-label="Phone number with country code"
            placeholder="+234 801 234 5678"
            value={phone}
            onChange={(e) => onPhone(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg text-sm bg-white border border-slate-300 focus:outline-none focus:border-[var(--color-brand)]"
          />
          <button
            type="button"
            disabled={busy || phone.replace(/\D/g, '').length < 8}
            onClick={() => onChoose('code')}
            className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
          >
            Get code
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm mb-3" style={{ color: 'var(--color-error)' }}>
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="w-full py-2 rounded-lg text-sm border border-slate-300 hover:bg-slate-100 transition-colors"
        style={{ color: 'var(--color-text-secondary)' }}
      >
        Cancel
      </button>
    </>
  );
}
