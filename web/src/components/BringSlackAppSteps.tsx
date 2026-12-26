'use client';

import { useEffect, useState } from 'react';
import CopyField from './CopyField';
import StepCard from './StepCard';
import { useSpace } from '../contexts/SpaceContext';
import { connectionsApi, slackAppInstallUrl } from '../lib/connections-api';
import { bringSlackAppApi, type Described, type SlackAppSetup } from '../lib/bring-slack-app-api';

const muted = { color: 'var(--color-text-secondary)' } as const;

const FIELDS = [
  { key: 'name', label: 'Name for this app here', type: 'text', max: 64 },
  { key: 'clientId', label: 'Client ID', type: 'text', max: 100 },
  { key: 'clientSecret', label: 'Client Secret', type: 'password', max: 200 },
  { key: 'signingSecret', label: 'Signing Secret', type: 'password', max: 200 },
] as const;

type Values = Record<(typeof FIELDS)[number]['key'], string>;
const EMPTY: Values = { name: '', clientId: '', clientSecret: '', signingSecret: '' };

export function StepApp({ onSaved }: { onSaved: (setup: SlackAppSetup) => void }) {
  const [values, setValues] = useState<Values>(EMPTY);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const complete = FIELDS.every((f) => values[f.key].trim() !== '') && understood;

  async function save() {
    if (busy || !complete) return;
    setBusy(true);
    setError('');
    try {
      const id = savedId ?? (await connectionsApi.addSlackApp(values)).connectionId;
      setSavedId(id);
      onSaved(await bringSlackAppApi.slackAppSetup(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  }

  return (
    <StepCard n={1} title="Copy your app's keys here">
      <p className="text-sm" style={muted}>
        Open your app at api.slack.com/apps, go to Basic Information and copy its keys here. Nothing changes in Slack
        until you finish the next step.
      </p>
      {FIELDS.map((f) => (
        <label key={f.key} className="block text-sm">
          <span style={muted}>{f.label}</span>
          <input
            className="field"
            type={f.type}
            value={values[f.key]}
            maxLength={f.max}
            autoComplete={f.type === 'password' ? 'new-password' : 'off'}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
          />
        </label>
      ))}
      <div
        className="rounded-lg p-3 text-sm space-y-2"
        style={{ background: 'var(--color-warning-light)', border: '1px solid var(--color-warning)' }}
      >
        <p>
          In the next step you point your app&apos;s Events and Interactivity addresses at ChannelOps. From then on,
          replies, removal events and button taps from this app go to ChannelOps only. A system that uses the same app
          today stops receiving them.
        </p>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          <span>I understand, and the old system does not need these.</span>
        </label>
      </div>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!complete || busy}
        className="primary-btn px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
      >
        Save and continue
      </button>
    </StepCard>
  );
}

const label = {
  color: 'var(--color-text-secondary)',
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
} as const;

function Path({ steps }: { steps: string[] }) {
  return (
    <div>
      <p style={label}>Go to</p>
      <ol
        aria-label="Where to click"
        className="flex flex-wrap gap-x-2 text-xs mt-0.5"
        style={{ color: 'var(--color-success)' }}
      >
        {steps.map((step, i) => (
          <li key={step}>
            {step}
            {i < steps.length - 1 && (
              <span aria-hidden="true" className="ml-2" style={muted}>
                →
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function List({ path, items }: { path: string[]; items: Described[] }) {
  return (
    <div className="text-sm space-y-2">
      <Path steps={path} />
      <p style={label}>Add these</p>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li
            key={i.name}
            className="rounded-md px-2 py-1"
            style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
          >
            <code>{i.name}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Address({ path, label, value }: { path: string[]; label: string; value: string }) {
  return (
    <div className="space-y-2 pt-3">
      <Path steps={path} />
      <CopyField label={label} value={value} />
    </div>
  );
}

function Manifest({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="text-sm space-y-1">
      <label htmlFor="slack-app-manifest" style={muted}>
        App manifest
      </label>
      <textarea
        id="slack-app-manifest"
        className="field font-mono text-xs"
        rows={6}
        readOnly
        value={value}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button type="button" onClick={copy} className="text-sm underline" style={muted}>
        {copied ? 'Copied' : 'Copy the manifest'}
      </button>
    </div>
  );
}

export function StepSetup({ setup }: { setup: SlackAppSetup }) {
  const { activeSpaceId } = useSpace();
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold" role="status">
        Keys saved. Now set the app up in Slack.
      </p>
      <StepCard n={2} title="Choose how to set up your app">
        <p className="text-sm" style={muted}>
          Either keep everything your app has and add only what is missing (steps 3 to 5), or replace its manifest with
          ours.
        </p>
        <details className="text-sm">
          <summary className="cursor-pointer" style={muted}>
            Or replace your app&apos;s manifest with ours
          </summary>
          <div className="mt-2 space-y-2">
            <p style={muted}>
              Best for a new, empty app. It replaces everything the app has now, so do not use it if the app does other
              things too.
            </p>
            <Path
              steps={[
                'Your app at api.slack.com/apps',
                'App Manifest',
                'Select all and delete',
                'Paste ours',
                'Save Changes',
              ]}
            />
            <p style={muted}>
              If Slack asks about the changes, confirm them. Everything is then set, so skip to step 6.
            </p>
            <Manifest value={JSON.stringify(setup.manifest, null, 2)} />
          </div>
        </details>
      </StepCard>
      <StepCard n={3} title="Add the permissions">
        <List
          path={['Your app at api.slack.com/apps', 'OAuth & Permissions', 'Bot Token Scopes', 'Add an OAuth Scope']}
          items={setup.scopes}
        />
      </StepCard>
      <StepCard n={4} title="Subscribe to events">
        <List
          path={[
            'Event Subscriptions',
            'Turn Enable Events on',
            'Subscribe to bot events',
            'Add Bot User Event',
            'Save Changes',
          ]}
          items={setup.events}
        />
      </StepCard>
      <StepCard n={5} title="Set the three addresses">
        <p className="text-sm" style={muted}>
          Slack keeps one Events address and one Interactivity address per app, so those two now point here.
        </p>
        <Address
          path={['OAuth & Permissions', 'Redirect URLs', 'Add New Redirect URL', 'Paste, then Save URLs']}
          label="Redirect URL"
          value={setup.redirectUrl}
        />
        <Address
          path={['Event Subscriptions', 'Request URL box', 'Paste (Slack shows Verified)']}
          label="Events Request URL"
          value={setup.eventsUrl}
        />
        <Address
          path={['Interactivity & Shortcuts', 'Turn Interactivity on', 'Request URL box', 'Paste, then Save Changes']}
          label="Interactivity Request URL"
          value={setup.interactionsUrl}
        />
      </StepCard>
      <StepCard n={6} title="Install it in Slack">
        <p className="text-sm" style={muted}>
          Slack will ask you to allow the app. You then come back here to choose the channels.
        </p>
        <a
          className="primary-btn inline-block px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
          href={slackAppInstallUrl(setup.connectionId, activeSpaceId)}
        >
          Install in Slack
        </a>
      </StepCard>
    </div>
  );
}

/** The set-up steps for an app that is saved but not installed yet, loaded again from its id. */
export function SlackAppSetupPanel({ connectionId, onClose }: { connectionId: string; onClose: () => void }) {
  const [setup, setSetup] = useState<SlackAppSetup | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    bringSlackAppApi.slackAppSetup(connectionId).then(
      (s) => live && setSetup(s),
      (err) => live && setError(err instanceof Error ? err.message : 'Something went wrong. Try again.'),
    );
    return () => {
      live = false;
    };
  }, [connectionId]);

  return (
    <div className="mt-3 space-y-3">
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {!setup && !error && (
        <p className="text-sm" style={muted}>
          Loading the steps…
        </p>
      )}
      {setup && <StepSetup setup={setup} />}
      <button type="button" className="text-sm underline" style={muted} onClick={onClose}>
        Close
      </button>
    </div>
  );
}
