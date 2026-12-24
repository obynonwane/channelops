'use client';

import { useState } from 'react';
import { useSpace } from '../contexts/SpaceContext';
import { connectionsApi, slackAppInstallUrl, type OwnSlackAppSaved } from '../lib/connections-api';

const muted = { color: 'var(--color-text-secondary)' } as const;
const field = 'w-full rounded-lg px-3 py-2 text-sm';
const fieldStyle = { border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' } as const;
const box = { background: 'var(--surface)', border: '1px solid var(--surface-border)' } as const;

const FIELDS = [
  { key: 'name', label: 'Name for this app here', type: 'text', max: 64 },
  { key: 'clientId', label: 'Client ID', type: 'text', max: 100 },
  { key: 'clientSecret', label: 'Client Secret', type: 'password', max: 200 },
  { key: 'signingSecret', label: 'Signing Secret', type: 'password', max: 200 },
] as const;

type Values = Record<(typeof FIELDS)[number]['key'], string>;
const EMPTY: Values = { name: '', clientId: '', clientSecret: '', signingSecret: '' };

function Address({ label, value }: { label: string; value: string }) {
  return (
    <label className="block text-sm">
      <span style={muted}>{label}</span>
      <input className={field} style={fieldStyle} value={value} readOnly onFocus={(e) => e.currentTarget.select()} />
    </label>
  );
}

function Saved({ saved, onDone }: { saved: OwnSlackAppSaved; onDone: () => void }) {
  const { activeSpaceId } = useSpace();
  return (
    <div className="space-y-2" role="status">
      <p className="text-sm font-semibold">Saved. Two more steps in Slack, then install.</p>
      <ol className="text-sm list-decimal ml-5 space-y-1" style={muted}>
        <li>In your Slack app, open OAuth &amp; Permissions, then Redirect URLs, and add the first address below.</li>
        <li>
          Open Event Subscriptions, turn it on, and paste the second address as the Request URL. Slack will say it is
          verified.
        </li>
      </ol>
      <Address label="Redirect URL" value={saved.redirectUrl} />
      <Address label="Request URL for events" value={saved.eventsUrl} />
      <a
        className="primary-btn inline-block px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
        href={slackAppInstallUrl(saved.connectionId, activeSpaceId)}
      >
        Install in Slack
      </a>
      <button type="button" className="text-sm underline ml-3" style={muted} onClick={onDone}>
        Done
      </button>
    </div>
  );
}

/** Adds a Slack app the customer made themselves, so partners see its own name and picture. */
export default function SlackOwnAppForm({ onSaved }: { onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>(EMPTY);
  const [saved, setSaved] = useState<OwnSlackAppSaved | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const complete = FIELDS.every((f) => values[f.key].trim() !== '');

  async function save() {
    if (busy || !complete) return;
    setBusy(true);
    setError('');
    try {
      setSaved(await connectionsApi.addSlackApp(values));
      setValues(EMPTY);
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    }
    setBusy(false);
  }

  if (!open) {
    return (
      <button type="button" className="text-sm underline mt-2" style={muted} onClick={() => setOpen(true)}>
        Use your own Slack app, with its own name and picture
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-lg p-3 space-y-2" style={box}>
      {saved ? (
        <Saved
          saved={saved}
          onDone={() => {
            setSaved(null);
            setOpen(false);
          }}
        />
      ) : (
        <>
          <p className="text-sm font-semibold">Add your own Slack app</p>
          <ol className="text-sm list-decimal ml-5 space-y-1" style={muted}>
            <li>
              Go to api.slack.com/apps, choose Create New App, then From scratch. Give it the name and picture you want
              partners to see.
            </li>
            <li>
              Open Basic Information and copy the Client ID, Client Secret and Signing Secret into the boxes below.
            </li>
          </ol>
          {FIELDS.map((f) => (
            <label key={f.key} className="block text-sm">
              <span style={muted}>{f.label}</span>
              <input
                className={field}
                style={fieldStyle}
                type={f.type}
                value={values[f.key]}
                maxLength={f.max}
                autoComplete={f.type === 'password' ? 'new-password' : 'off'}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </label>
          ))}
          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={save}
              disabled={!complete || busy}
              className="primary-btn px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
            >
              Save app
            </button>
            <button type="button" className="text-sm underline" style={muted} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}
