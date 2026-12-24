'use client';

import { useState } from 'react';
import CopyField from './CopyField';
import StepCard from './StepCard';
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

function Saved({ saved, onDone }: { saved: OwnSlackAppSaved; onDone: () => void }) {
  const { activeSpaceId } = useSpace();
  return (
    <div className="space-y-3" role="status">
      <p className="text-sm font-semibold">Saved. Two things to set in Slack, then install.</p>
      <StepCard n={1} title="Add the Redirect URL">
        <p className="text-sm" style={muted}>
          In your Slack app, open OAuth &amp; Permissions, then Redirect URLs, and add this address.
        </p>
        <CopyField label="Redirect URL" value={saved.redirectUrl} />
      </StepCard>
      <StepCard n={2} title="Turn on events">
        <p className="text-sm" style={muted}>
          Open Event Subscriptions, turn it on, and paste this address as the Request URL. Slack will say it is
          verified.
        </p>
        <CopyField label="Request URL for events" value={saved.eventsUrl} />
      </StepCard>
      <StepCard n={3} title="Install it">
        <div className="flex items-center gap-3">
          <a
            className="primary-btn inline-block px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
            href={slackAppInstallUrl(saved.connectionId, activeSpaceId)}
          >
            Install in Slack
          </a>
          <button type="button" className="text-sm underline" style={muted} onClick={onDone}>
            Done
          </button>
        </div>
      </StepCard>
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
    <div
      className="mt-3 rounded-xl p-4 space-y-3"
      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
    >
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
          <StepCard n={1} title="Make the app in Slack">
            <p className="text-sm" style={muted}>
              Go to api.slack.com/apps, choose Create New App, then From scratch. Give it the name and picture you want
              partners to see.
            </p>
          </StepCard>
          <StepCard n={2} title="Copy its keys here">
            <p className="text-sm" style={muted}>
              Open Basic Information and copy the Client ID, Client Secret and Signing Secret into the boxes below.
            </p>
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
          </StepCard>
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
