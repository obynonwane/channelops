'use client';

import { useEffect, useState } from 'react';
import { spaces, type Space } from '../lib/api';
import LookPictureField from './LookPictureField';
import { connectionsApi, type LookChange } from '../lib/connections-api';

const muted = { color: 'var(--color-text-secondary)' } as const;
const field = 'w-full rounded-lg px-3 py-2 text-sm';
const fieldStyle = { border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' } as const;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

/** A Space can show a bot or app with its own name, description and picture. A field left empty keeps what it had. */
export default function SpaceLookForm({
  connectionId,
  noun,
  withPicture = true,
  onSaved,
  onCancel,
}: {
  connectionId: string;
  noun: string;
  withPicture?: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [list, setList] = useState<Space[] | null>(null);
  const [spaceId, setSpaceId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [logo, setLogo] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    spaces
      .list()
      .then((r) => setList(r.spaces))
      .catch((err) => setError(messageOf(err)));
  }, []);

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const change = (): LookChange => ({
    ...(name.trim() && { displayName: name.trim() }),
    ...(description.trim() && { description: description.trim() }),
    ...(logo.trim() && { logoUrl: logo.trim() }),
  });

  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm" style={muted}>
        Show this {noun} differently in one Space. Messages sent from that Space use this name and picture.
      </p>
      <label className="block text-sm">
        <span style={muted}>Space</span>
        <select className={field} style={fieldStyle} value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
          <option value="">Choose a Space</option>
          {list?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span style={muted}>Name partners see in this Space</span>
        <input
          className={field}
          style={fieldStyle}
          value={name}
          maxLength={64}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        <span style={muted}>Description in this Space</span>
        <input
          className={field}
          style={fieldStyle}
          value={description}
          maxLength={120}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      {withPicture && (
        <LookPictureField
          value={logo}
          onChange={setLogo}
          upload={spaceId ? (file) => connectionsApi.uploadSpaceLookPicture(connectionId, spaceId, file) : null}
          whyNot="Choose a Space first."
          addressLabel="Picture address in this Space (https)"
        />
      )}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          disabled={!spaceId || Object.keys(change()).length === 0}
          onClick={() => run(() => connectionsApi.saveSpaceLook(connectionId, spaceId, change()))}
          className="primary-btn px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
        >
          Save for this Space
        </button>
        <button
          type="button"
          disabled={!spaceId}
          onClick={() => run(() => connectionsApi.removeSpaceLook(connectionId, spaceId))}
          className="text-sm underline disabled:opacity-50"
          style={muted}
        >
          Use the {noun}&apos;s own look here
        </button>
        <button type="button" onClick={onCancel} className="text-sm underline" style={muted}>
          Cancel
        </button>
      </div>
    </div>
  );
}
