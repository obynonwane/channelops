'use client';

import { useState } from 'react';
import { partners as partnersApi } from '../lib/api';
import { SpaceTagsField } from './SpaceTagsField';

/** The tags of one partner, editable in place. */
export function PartnerTags({
  partnerId,
  spaceId,
  tags,
  onSaved,
  readOnly = false,
}: {
  partnerId: string;
  spaceId: string | null;
  tags: string[];
  onSaved: (tags: string[]) => void;
  readOnly?: boolean;
}) {
  const [value, setValue] = useState(tags);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const changed = value.join('\n') !== tags.join('\n');

  async function save() {
    setSaving(true);
    setError('');
    try {
      await partnersApi.update(partnerId, { tags: value });
      onSaved(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save the tags. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section style={{ marginTop: 24 }}>
      <h2
        style={{
          fontSize: 13,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          color: 'var(--color-text-secondary)',
          marginBottom: 12,
        }}
      >
        Tags
      </h2>
      {readOnly ? (
        <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)' }}>
          {tags.length > 0 ? tags.join(', ') : 'No tags.'}
        </p>
      ) : (
        <SpaceTagsField spaceId={spaceId} value={value} onChange={setValue} />
      )}
      {changed && (
        <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save tags'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setValue(tags)}>
            Cancel
          </button>
        </div>
      )}
      {error && <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--color-error)' }}>{error}</p>}
    </section>
  );
}
