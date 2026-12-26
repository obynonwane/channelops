'use client';

import { useState } from 'react';
import CopyField from './CopyField';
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
  const [error, setError] = useState('');
  const complete = FIELDS.every((f) => values[f.key].trim() !== '') && understood;

  async function save() {
    if (busy || !complete) return;
    setBusy(true);
    setError('');
    try {
      const saved = await connectionsApi.addSlackApp(values);
      onSaved(await bringSlackAppApi.slackAppSetup(saved.connectionId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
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
        style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.35)' }}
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
    </div>
  );
}

function List({ title, how, items }: { title: string; how: string; items: Described[] }) {
  return (
    <div className="text-sm">
      <p className="font-medium">{title}</p>
      <p style={muted}>{how}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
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

function Address({ how, label, value }: { how: string; label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-sm" style={muted}>
        {how}
      </p>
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
    <div className="space-y-4">
      <p className="text-sm" style={muted}>
        Two ways to set up your app. Either replace its manifest with ours (just below), or keep everything it has and
        add only what is missing from the two lists, then set the three addresses. Slack keeps one Events address and
        one Interactivity address per app, so those two now point here.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer" style={muted}>
          Or replace your app's manifest with ours
        </summary>
        <div className="mt-2 space-y-2">
          <p style={muted}>
            Best for a new, empty app. It replaces everything the app has now, so do not use it if the app does other
            things too.
          </p>
          <Manifest value={JSON.stringify(setup.manifest, null, 2)} />
        </div>
      </details>
      <List
        title="Permissions"
        how="In your app at api.slack.com/apps, open OAuth & Permissions and scroll to Bot Token Scopes. Choose Add an OAuth Scope and pick each one you do not have."
        items={setup.scopes}
      />
      <List
        title="Events"
        how="Open Event Subscriptions, turn Enable Events on, then open Subscribe to bot events. Choose Add Bot User Event and pick each one you do not have. Save Changes."
        items={setup.events}
      />
      <Address
        how="Back in OAuth & Permissions, find Redirect URLs, choose Add New Redirect URL, paste this and choose Save URLs."
        label="Redirect URL"
        value={setup.redirectUrl}
      />
      <Address
        how="In Event Subscriptions, paste this in the Request URL box. Slack shows Verified when it works."
        label="Events Request URL"
        value={setup.eventsUrl}
      />
      <Address
        how="Open Interactivity & Shortcuts, turn Interactivity on, paste this in the Request URL box and choose Save Changes."
        label="Interactivity Request URL"
        value={setup.interactionsUrl}
      />
      <a
        className="primary-btn inline-block px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
        href={slackAppInstallUrl(setup.connectionId, activeSpaceId)}
      >
        Install in Slack
      </a>
    </div>
  );
}
