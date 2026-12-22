'use client';

import { useState } from 'react';
import Link from 'next/link';
import { announcements } from '../lib/api';

type Props = {
  id: string;
  title: string;
  source: string;
  onSaved: (fields: { title: string; source: string }) => void;
  onDeleted: () => void;
};

const FIELD_STYLE = {
  border: '1px solid var(--surface-border)',
  background: 'var(--color-surface-subtle)',
  color: 'var(--color-text)',
  fontFamily: 'inherit',
  boxSizing: 'border-box',
} as const;

function reasonOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export default function DraftControls({ id, title, source, onSaved, onDeleted }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view');
  const [newTitle, setNewTitle] = useState(title);
  const [newSource, setNewSource] = useState(source);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function open(next: 'edit' | 'confirm') {
    setNewTitle(title);
    setNewSource(source);
    setError('');
    setMode(next);
  }

  async function save() {
    setBusy(true);
    setError('');
    const fields = { title: newTitle.trim(), source: newSource.trim() };
    try {
      await announcements.update(id, fields);
      onSaved(fields);
      setMode('view');
    } catch (err) {
      setError(reasonOf(err, 'Could not save your changes. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await announcements.delete(id);
      onDeleted();
    } catch (err) {
      setError(reasonOf(err, 'Could not delete this draft. Please try again.'));
      setBusy(false);
    }
  }

  const empty = newTitle.trim() === '' || newSource.trim() === '';

  return (
    <div className="mb-4">
      {mode === 'view' && (
        <div className="flex flex-wrap gap-2">
          <Link className="btn btn-primary" href={`/announcements/new?draftId=${id}`}>
            Continue
          </Link>
          <button className="btn btn-secondary" onClick={() => open('edit')}>
            Edit draft
          </button>
          <button className="btn btn-secondary" style={{ color: 'var(--color-error)' }} onClick={() => open('confirm')}>
            Delete draft
          </button>
        </div>
      )}
      {mode === 'edit' && (
        <div className="flex flex-col gap-3">
          <label className="text-xs font-medium" style={{ color: 'var(--color-text-secondary)' }}>
            Title
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              maxLength={200}
              className="w-full rounded-lg p-3 text-sm mt-1"
              style={FIELD_STYLE}
            />
          </label>
          <label className="text-xs font-medium" style={{ color: 'var(--color-text-secondary)' }}>
            Message
            <textarea
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              rows={8}
              className="w-full rounded-lg p-3 text-sm mt-1"
              style={FIELD_STYLE}
            />
          </label>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={save} disabled={busy || empty}>
              Save changes
            </button>
            <button className="btn btn-secondary" onClick={() => setMode('view')} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {mode === 'confirm' && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm" style={{ color: 'var(--color-text)' }}>
            Delete this draft? This cannot be undone.
          </p>
          <button
            className="btn btn-secondary"
            style={{ color: 'var(--color-error)' }}
            onClick={remove}
            disabled={busy}
          >
            Yes, delete
          </button>
          <button className="btn btn-secondary" onClick={() => setMode('view')} disabled={busy}>
            Keep it
          </button>
        </div>
      )}
      {error && (
        <p className="text-sm mt-2" role="alert" style={{ color: 'var(--color-error)' }}>
          {error}
        </p>
      )}
    </div>
  );
}
