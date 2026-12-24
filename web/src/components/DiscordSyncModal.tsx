'use client';

import { useState } from 'react';
import ChannelEnvAndAudience, { audienceReady, envAndAudiences, type ChannelEnv } from './ChannelEnvAndAudience';

type Props = { onSync: (audiences: string[], env: ChannelEnv) => void; onClose: () => void };

export default function DiscordSyncModal({ onSync, onClose }: Props) {
  const [names, setNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');
  return (
    <div
      role="dialog"
      aria-label="Sync Discord channels"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--overlay-dim)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="space-y-4"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 16,
          width: '100%',
          maxWidth: 480,
          padding: 24,
        }}
      >
        <h2 className="text-base font-semibold">Sync Discord channels</h2>
        <p className="text-sm">
          New channels from this server will be added with these settings. Channels you already added keep theirs.
        </p>
        <ChannelEnvAndAudience env={env} onEnvChange={setEnv} audienceNames={names} onAudienceNamesChange={setNames} />
        <div className="flex justify-end gap-2">
          <button type="button" className="text-sm px-3 py-2" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="text-sm px-3 py-2 rounded-lg text-white disabled:opacity-50"
            style={{ background: 'var(--accent)' }}
            disabled={!audienceReady(env, names)}
            onClick={() => onSync(envAndAudiences(env, names).audiences, env)}
          >
            Sync channels
          </button>
        </div>
      </div>
    </div>
  );
}
