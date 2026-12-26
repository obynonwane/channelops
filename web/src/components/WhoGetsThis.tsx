'use client';

import SendToPicker, { type SendTo } from './SendToPicker';
import SendThrough, { type Via } from './SendThrough';
import type { PickedChannel, StaticChannel } from './send-to/sources';

type Props = {
  spaceId?: string;
  channels?: StaticChannel[];
  knownChannels?: PickedChannel[];
  value: SendTo;
  onChange: (next: SendTo) => void;
  via: Via;
  onViaChange: (next: Via) => void;
  allowEveryone?: boolean;
  heading?: boolean;
  bare?: boolean;
};

export default function WhoGetsThis({ via, onViaChange, heading = true, bare = false, ...picker }: Props) {
  return (
    <section
      style={
        bare
          ? undefined
          : {
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              padding: 20,
              marginBottom: 20,
            }
      }
    >
      {heading && !bare && (
        <h2 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>Who gets this</h2>
      )}
      <SendToPicker {...picker} />
      <SendThrough value={via} onChange={onViaChange} divided />
    </section>
  );
}
