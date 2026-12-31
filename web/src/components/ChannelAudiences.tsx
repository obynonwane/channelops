'use client';

import { useState } from 'react';
import AudiencePicker from './AudiencePicker';
import { audiences as audiencesApi } from '../lib/api';
import { allAudiences } from '../lib/all-audiences';

type Props = {
  channelId: string;
  env?: string;
  audiences: { id: string; name: string }[];
  onChanged: () => void;
  editing: boolean;
  onDone: () => void;
};

const SAVE_FAILED = 'We could not save the audiences. Please try again.';

async function idsFor(names: string[]): Promise<string[]> {
  const audiences = await allAudiences();
  const byName = new Map(audiences.map((a) => [a.name.toLowerCase(), a.id]));
  const ids: string[] = [];
  for (const name of names) {
    const known = byName.get(name.toLowerCase());
    ids.push(known ?? (await audiencesApi.create(name)).audience.id);
  }
  return ids;
}

type EditorProps = Pick<Props, 'channelId' | 'env' | 'audiences' | 'onChanged'> & { onDone: () => void };

function AudienceEditor({ channelId, env, audiences, onChanged, onDone }: EditorProps) {
  const mayBeEmpty = env === 'test';
  const [names, setNames] = useState(() => audiences.map((a) => a.name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await audiencesApi.setForChannel(channelId, await idsFor(names));
      onDone();
      onChanged();
    } catch {
      setError(SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 py-2" style={{ minWidth: 260 }}>
      <AudiencePicker value={names} onChange={setNames} />
      {error && <p className="text-red-600 text-xs">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || (names.length === 0 && !mayBeEmpty)}
          className="primary-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50"
        >
          Save audiences
        </button>
        <button type="button" onClick={onDone} className="text-xs text-slate-600 underline">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The audiences of one channel. The editor opens when `editing` is true; the Actions menu turns that on. */
export default function ChannelAudiences({ editing, ...rest }: Props) {
  if (editing) return <AudienceEditor {...rest} />;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rest.audiences.length === 0 && <span className="text-xs text-slate-500">No audience</span>}
      {rest.audiences.map((a) => (
        <span key={a.id} className="rounded-full px-2 py-0.5 text-xs border border-slate-300 text-slate-700 bg-white">
          {a.name}
        </span>
      ))}
    </div>
  );
}
