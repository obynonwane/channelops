'use client';

import { useState } from 'react';
import { connectors } from '@/lib/api';
import ChannelEnvAndAudience, {
  audienceReady,
  envAndAudiences,
  type ChannelEnv,
} from '@/components/ChannelEnvAndAudience';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

const fallbackCallbackUrl = (platform: Platform) => `${API_URL}/webhooks/${platform}`;

type Platform = 'mattermost' | 'rocketchat';
type Field = 'serverUrl' | 'botToken' | 'userId' | 'channelId' | 'channelName';

const PLATFORMS: Record<
  Platform,
  {
    title: string;
    fields: { key: Field; label: string; secret?: boolean; hint: string }[];
    steps: string;
  }
> = {
  mattermost: {
    title: 'Connect Mattermost',
    steps:
      'In Mattermost, open System Console → Integrations → Outgoing Webhooks, then add one for the channels to watch.',
    fields: [
      { key: 'serverUrl', label: 'Server address', hint: 'https://chat.example.com' },
      { key: 'botToken', label: 'Bot token', secret: true, hint: 'From Integrations → Bot Accounts' },
      { key: 'channelId', label: 'Channel ID', hint: 'Channel menu → View info' },
      { key: 'channelName', label: 'Channel name', hint: 'e.g. partner-updates' },
    ],
  },
  rocketchat: {
    title: 'Connect Rocket.Chat',
    steps:
      'In Rocket.Chat, open Administration → Integrations → New → Outgoing WebHook, then choose the rooms to watch.',
    fields: [
      { key: 'serverUrl', label: 'Server address', hint: 'https://chat.example.com' },
      { key: 'botToken', label: 'Bot token', secret: true, hint: 'A personal access token of the bot user' },
      { key: 'userId', label: 'Bot user ID', hint: 'Shown next to the token when you create it' },
      { key: 'channelId', label: 'Room ID', hint: 'Room info → the ID in the address' },
      { key: 'channelName', label: 'Channel name', hint: 'e.g. general' },
    ],
  },
};

const inputCls =
  'w-full px-3 py-2 rounded-lg text-sm bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)]';
const buttonCls = 'flex-1 py-2 rounded-lg text-sm border border-slate-300 text-slate-600 hover:bg-slate-100';

function SecretStep({
  platform,
  secret,
  callbackUrl,
  intro,
  replacing = false,
  onDone,
}: {
  platform: Platform;
  secret: string;
  callbackUrl?: string;
  intro: string;
  replacing?: boolean;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const { steps } = PLATFORMS[platform];
  return (
    <div className="space-y-4 text-sm text-slate-600">
      <p className="text-green-700">{intro}</p>
      {replacing ? (
        <ol className="list-decimal pl-5 space-y-1">
          <li>Open the webhook you set up earlier in {platform === 'mattermost' ? 'Mattermost' : 'Rocket.Chat'}.</li>
          <li>Replace the token in it with the secret code below and save.</li>
        </ol>
      ) : (
        <ol className="list-decimal pl-5 space-y-1">
          <li>{steps}</li>
          <li>
            Set the callback address to <code className="text-slate-900 break-all">{callbackUrl}</code>
          </li>
          <li>Paste the secret code below into the token field of that webhook.</li>
        </ol>
      )}
      <div className="rounded-lg p-3 bg-slate-50 border border-slate-200">
        <p className="text-xs text-slate-500 mb-1">Secret code. It is shown only once, so copy it now.</p>
        <code className="text-slate-900 break-all select-all">{secret}</code>
      </div>
      {copyFailed && <p className="text-red-600">We could not copy it. Select the secret above and copy it by hand.</p>}
      <div className="flex gap-3">
        <button
          onClick={() => {
            const copy = navigator.clipboard?.writeText(secret) ?? Promise.reject(new Error('no clipboard'));
            copy.then(
              () => setCopied(true),
              () => setCopyFailed(true),
            );
          }}
          className={buttonCls}
        >
          {copied ? 'Copied' : 'Copy secret'}
        </button>
        <button onClick={onDone} className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white">
          Done
        </button>
      </div>
    </div>
  );
}

export function SelfHostedChatModal({
  platform,
  onClose,
  onConnected,
}: {
  platform: Platform;
  onClose: () => void;
  onConnected: () => void;
}) {
  const { title, fields } = PLATFORMS[platform];
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');
  const [callbackUrl, setCallbackUrl] = useState('');
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');
  const ready = fields.every(({ key }) => (values[key] ?? '').trim()) && audienceReady(env, audienceNames);

  async function connect() {
    setError('');
    if (!/^https?:\/\/\S+$/.test((values['serverUrl'] ?? '').trim())) {
      setError('The server address must start with https://, for example https://chat.example.com');
      return;
    }
    setBusy(true);
    const body = {
      ...Object.fromEntries(fields.map(({ key }) => [key, (values[key] ?? '').trim()])),
      ...envAndAudiences(env, audienceNames),
    };
    try {
      const result =
        platform === 'mattermost'
          ? await connectors.mattermost.connect(body as unknown as Parameters<typeof connectors.mattermost.connect>[0])
          : await connectors.rocketchat.connect(body as unknown as Parameters<typeof connectors.rocketchat.connect>[0]);
      setCallbackUrl(result.webhookCallbackUrl || fallbackCallbackUrl(platform));
      setSecret(result.webhookSecret);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not connect. Check the details and try again.');
    } finally {
      setBusy(false);
    }
  }

  function finish() {
    onConnected();
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !secret) onClose();
      }}
    >
      <div
        className="rounded-2xl p-6 w-full max-w-lg"
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--color-text)' }}
      >
        <h2 className="text-lg font-bold mb-4">{title}</h2>
        {secret ? (
          <SecretStep
            platform={platform}
            secret={secret}
            callbackUrl={callbackUrl}
            intro="✓ Connected. Now let ChannelOps see partner replies."
            onDone={finish}
          />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) void connect();
            }}
          >
            {fields.map(({ key, label, secret: hidden, hint }) => (
              <label key={key} className="block text-xs font-medium text-slate-600">
                {label}
                <input
                  type={hidden ? 'password' : 'text'}
                  value={values[key] ?? ''}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                  placeholder={hint}
                  className={`${inputCls} mt-1.5`}
                />
              </label>
            ))}
            <ChannelEnvAndAudience
              env={env}
              onEnvChange={setEnv}
              audienceNames={audienceNames}
              onAudienceNamesChange={setAudienceNames}
            />
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} className={buttonCls}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !ready}
                className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Connecting…' : 'Connect'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function NewSecretModal({
  platform,
  secret,
  onClose,
}: {
  platform: Platform;
  secret: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.7)' }}>
      <div
        className="rounded-2xl p-6 w-full max-w-lg"
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--color-text)' }}
      >
        <h2 className="text-lg font-bold mb-4">New secret code</h2>
        <SecretStep
          platform={platform}
          secret={secret}
          intro="Here is a new secret code. The old one no longer works, so update the webhook you set up earlier."
          replacing
          onDone={onClose}
        />
      </div>
    </div>
  );
}

export function NewSecretButton({ revoked, busy, onClick }: { revoked: boolean; busy: boolean; onClick: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (revoked) return null;
  if (confirming)
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-600">The old secret stops working. Continue?</span>
        <button
          onClick={() => {
            setConfirming(false);
            onClick();
          }}
          className="text-xs px-2 py-1 rounded text-red-600 border border-red-400/30 hover:bg-red-500/10 transition-colors"
        >
          Yes
        </button>
        <button
          onClick={() => setConfirming(false)}
          className="text-xs px-2 py-1 rounded text-slate-500 border border-slate-300 hover:bg-slate-100 transition-colors"
        >
          Cancel
        </button>
      </div>
    );
  return (
    <button
      onClick={() => setConfirming(true)}
      disabled={busy}
      className="text-xs px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
    >
      {busy ? 'Working…' : 'New secret'}
    </button>
  );
}
