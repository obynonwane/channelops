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
  canEdit?: boolean;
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

export default function ChannelAudiences({ channelId, env = 'live', audiences, onChanged, canEdit = true }: Props) {
  const mayBeEmpty = env === 'test';
  const [editing, setEditing] = useState(false);
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await audiencesApi.setForChannel(channelId, await idsFor(names));
      setEditing(false);
      onChanged();
    } catch {
      setError(SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {audiences.length === 0 && <span className="text-xs text-slate-500">No audience</span>}
        {audiences.map((a) => (
          <span key={a.id} className="rounded-full px-2 py-0.5 text-xs border border-slate-300 text-slate-700 bg-white">
            {a.name}
          </span>
        ))}
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setNames(audiences.map((a) => a.name));
              setEditing(true);
            }}
            className="text-xs text-slate-600 underline underline-offset-2 hover:text-slate-900"
          >
            Change audiences
          </button>
        )}
      </div>
    );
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
        <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate-600 underline">
          Cancel
        </button>
      </div>
    </div>
  );
}
