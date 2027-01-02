'use client';

import { useEffect, useMemo, useState } from 'react';
import { whatsappLinked, type LinkedGroup } from '@/lib/whatsapp-linked-api';
import { useRefreshWhile } from '@/lib/use-refresh-while';
import ChannelEnvAndAudience, {
  audienceReady,
  envAndAudiences,
  type ChannelEnv,
} from '@/components/ChannelEnvAndAudience';

type Props = { connectionId: string; onDone: (added: number) => void; onSkip: () => void };

function ChannelsNote({ loaded, missing }: { loaded: boolean; missing: boolean }) {
  if (!loaded || !missing) return null;
  return (
    <p
      role="status"
      className="text-sm mb-4 rounded-lg px-3 py-2"
      style={{ background: 'var(--color-warning-light)', color: 'var(--color-text)' }}
    >
      Your channels could not be loaded just now, so only groups are shown. Close this and open it again to try once
      more.
    </p>
  );
}

function ChannelTag({ kind }: { kind: string }) {
  if (kind !== 'newsletter') return null;
  return (
    <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
      Channel
    </span>
  );
}

export function GroupPicker({ connectionId, onDone, onSkip }: Props) {
  const [groups, setGroups] = useState<LinkedGroup[] | null>(null);
  const [channelsMissing, setChannelsMissing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(): Promise<void> {
    const answer = await whatsappLinked.groups(connectionId);
    if (!answer.loading) {
      setGroups(answer.targets);
      setChannelsMissing(Boolean(answer.channelsUnavailable));
    }
  }
  useEffect(() => {
    load().catch(() => setError('Could not load your groups and channels. Please try again.'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useRefreshWhile(groups === null, load, 2000);

  const shown = useMemo(
    () => (groups ?? []).filter((g) => g.name.toLowerCase().includes(search.trim().toLowerCase())),
    [groups, search],
  );
  const toggle = (jid: string) => setPicked((p) => (p.includes(jid) ? p.filter((x) => x !== jid) : [...p, jid]));

  async function add() {
    setBusy(true);
    setError('');
    try {
      const res = await whatsappLinked.addGroups(connectionId, {
        jids: picked,
        ...envAndAudiences(env, audienceNames),
      });
      onDone(res.channelIds.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add them. Please try again.');
      setPicked([]);
      setGroups(null);
      load().catch(() => undefined);
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="text-lg font-bold mb-1">Choose your groups and channels</h2>
      <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
        Pick the WhatsApp groups and channels ChannelOps may post in. Channels are listed only when you own or manage
        them. You can add more later.
      </p>
      <ChannelsNote loaded={groups !== null} missing={channelsMissing} />
      {groups === null ? (
        <div
          className="rounded-xl h-40 flex items-center justify-center text-sm mb-4"
          style={{ background: 'var(--color-surface-subtle)', color: 'var(--color-text-muted)' }}
        >
          Loading your groups and channels…
        </div>
      ) : groups.length === 0 ? (
        <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
          Nothing to choose yet. Add this phone to a group in WhatsApp, or make it an owner or admin of a channel, then
          come back and choose it here.
        </p>
      ) : (
        <>
          <input
            type="search"
            aria-label="Search your groups and channels"
            placeholder="Search groups and channels"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full px-3 py-2 mb-2 rounded-lg text-sm bg-white border border-slate-300 focus:outline-none focus:border-[var(--color-brand)]"
          />
          <ul
            className="max-h-52 overflow-y-auto rounded-xl mb-4 divide-y"
            style={{ border: '1px solid var(--color-border)' }}
          >
            {shown.map((g) => (
              <li key={g.jid}>
                <label
                  className={`flex items-center gap-3 px-3 py-2.5 text-sm ${g.canPost ? 'cursor-pointer' : 'opacity-50'}`}
                >
                  <input
                    type="checkbox"
                    disabled={!g.canPost}
                    checked={picked.includes(g.jid)}
                    onChange={() => toggle(g.jid)}
                    className="h-4 w-4 accent-[var(--color-brand)]"
                  />
                  <span className="flex-1 truncate">{g.name}</span>
                  <ChannelTag kind={g.kind} />
                  {!g.canPost && (
                    <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      Only admins can post
                    </span>
                  )}
                </label>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="px-3 py-4 text-sm" style={{ color: 'var(--color-text-muted)' }}>
                Nothing matches your search.
              </li>
            )}
          </ul>
          <div className="mb-4">
            <ChannelEnvAndAudience
              env={env}
              onEnvChange={setEnv}
              audienceNames={audienceNames}
              onAudienceNamesChange={setAudienceNames}
            />
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm mb-3" style={{ color: 'var(--color-error)' }}>
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onSkip}
          className="flex-1 py-2 rounded-lg text-sm border border-slate-300 hover:bg-slate-100 transition-colors"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Not now
        </button>
        <button
          type="button"
          disabled={busy || picked.length === 0 || !audienceReady(env, audienceNames)}
          onClick={add}
          className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Adding…' : picked.length ? `Add ${picked.length} selected` : 'Add selected'}
        </button>
      </div>
    </>
  );
}
