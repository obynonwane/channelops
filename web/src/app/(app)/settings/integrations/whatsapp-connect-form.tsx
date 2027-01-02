'use client';

import { useState } from 'react';
import { connectors } from '../../../../lib/api';
import ChannelEnvAndAudience, {
  audienceReady,
  envAndAudiences,
  type ChannelEnv,
} from '../../../../components/ChannelEnvAndAudience';

type Props = { onBack: () => void; onConnected: () => void };

const inputCls =
  'w-full px-3 py-2 rounded-lg text-sm bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors';

type FieldProps = {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  type?: string;
  onChange: (v: string) => void;
};

function Field({ id, label, value, placeholder, type = 'text', onChange }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-600 mb-1.5">
        {label}
      </label>
      <input
        id={id}
        type={type}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={inputCls}
      />
    </div>
  );
}

export default function WhatsAppConnectForm({ onBack, onConnected }: Props) {
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const ready =
    phoneNumberId.trim() &&
    accessToken.trim() &&
    phoneNumber.trim() &&
    /^\d{5,30}$/.test(wabaId.trim()) &&
    (!appSecret.trim() || appSecret.trim().length >= 8) &&
    audienceReady(env, audienceNames);

  async function connect() {
    setConnecting(true);
    setError('');
    try {
      await connectors.whatsapp.connect({
        phoneNumberId: phoneNumberId.trim(),
        accessToken: accessToken.trim(),
        phoneNumber: phoneNumber.trim(),
        wabaId: wabaId.trim(),
        ...(appSecret.trim() ? { appSecret: appSecret.trim() } : {}),
        ...envAndAudiences(env, audienceNames),
      });
      onConnected();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'We could not connect WhatsApp. Please try again.');
    } finally {
      setConnecting(false);
    }
  }

  return (
    <>
      <p className="text-slate-600 text-sm mb-5">
        Connect a WhatsApp Business number from your Meta Business account. You can find these details in Meta&apos;s
        WhatsApp settings.
      </p>
      <div className="space-y-4">
        <Field
          id="wa-phone-id"
          label="Phone number ID"
          value={phoneNumberId}
          placeholder="1234567890"
          onChange={setPhoneNumberId}
        />
        <Field
          id="wa-waba"
          label="WhatsApp Business Account ID (digits only)"
          value={wabaId}
          placeholder="1234567890"
          onChange={setWabaId}
        />
        <Field
          id="wa-token"
          label="Access token"
          type="password"
          value={accessToken}
          placeholder="••••••••••••••••••••"
          onChange={setAccessToken}
        />
        <Field
          id="wa-number"
          label="WhatsApp phone number"
          value={phoneNumber}
          placeholder="+15550001111"
          onChange={setPhoneNumber}
        />
        <Field
          id="wa-secret"
          label="App secret (optional, at least 8 characters)"
          type="password"
          value={appSecret}
          placeholder="Lets us confirm replies really come from Meta"
          onChange={setAppSecret}
        />
        <ChannelEnvAndAudience
          env={env}
          onEnvChange={setEnv}
          audienceNames={audienceNames}
          onAudienceNamesChange={setAudienceNames}
        />
        {error && <p className="text-red-600 text-sm">{error}</p>}
        <div className="flex gap-3 pt-2">
          <button
            onClick={onBack}
            className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            ← Back
          </button>
          <button
            onClick={connect}
            disabled={connecting || !ready}
            className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
          >
            {connecting ? 'Connecting…' : 'Next →'}
          </button>
        </div>
      </div>
    </>
  );
}
