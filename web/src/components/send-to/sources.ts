import { useEffect, useMemo, useState } from 'react';
import { channels as channelsApi, type ChannelSummary, type PickChannel, type PickPage } from '../../lib/api';

export const SMALL_SPACE = 8;

export type PickQuery = { q: string; audienceId: string; platform: string; cursor?: string };
export type PickedChannel = { id: string; name: string; platform?: string };

export type ChannelSource = {
  summary: ChannelSummary;
  load: (query: PickQuery) => Promise<PickPage>;
  oneFromEach: () => Promise<PickedChannel[]>;
  recent: () => Promise<PickedChannel[]>;
};

export type StaticChannel = {
  id: string;
  name: string;
  platform: string;
  workspaceName?: string | null | undefined;
  audiences?: { id: string; name: string }[] | undefined;
};

function summarise(list: PickChannel[]): ChannelSummary {
  const counts = new Map<string, { id: string; name: string; channelCount: number }>();
  for (const channel of list) {
    for (const a of channel.audiences) {
      const entry = counts.get(a.id) ?? { id: a.id, name: a.name, channelCount: 0 };
      entry.channelCount += 1;
      counts.set(a.id, entry);
    }
  }
  return {
    total: list.length,
    platforms: [...new Set(list.map((c) => c.platform))].sort(),
    audiences: [...counts.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** One channel for each audience, preferring a channel that covers several audiences at once. */
function oneFromEach(list: PickChannel[]): PickedChannel[] {
  const covered = new Set<string>();
  const chosen: PickedChannel[] = [];
  const gain = (c: PickChannel) => c.audiences.filter((a) => !covered.has(a.id)).length;
  for (const audience of summarise(list).audiences) {
    if (covered.has(audience.id)) continue;
    const candidates = list.filter((c) => c.audiences.some((a) => a.id === audience.id));
    const best = candidates.reduce((a, b) => (gain(b) > gain(a) ? b : a));
    chosen.push({ id: best.id, name: best.name, platform: best.platform });
    for (const a of best.audiences) covered.add(a.id);
  }
  return chosen;
}

function matches(channel: PickChannel, query: PickQuery): boolean {
  const q = query.q.trim().toLowerCase();
  const text = `${channel.name} ${channel.workspaceName ?? ''} ${channel.platform}`.toLowerCase();
  return (
    (!q || text.includes(q)) &&
    (!query.platform || channel.platform === query.platform) &&
    (!query.audienceId || channel.audiences.some((a) => a.id === query.audienceId))
  );
}

/** A list the page already holds: searched and filtered in the browser, in one page. */
export function staticSource(list: StaticChannel[]): ChannelSource {
  const full: PickChannel[] = list
    .map((c) => ({ ...c, audiences: c.audiences ?? [] }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    summary: summarise(full),
    load: async (query) => {
      const found = full.filter((c) => matches(c, query));
      return { channels: found, total: found.length, nextCursor: null };
    },
    oneFromEach: async () => oneFromEach(full),
    recent: async () => [],
  };
}

export function serverSource(spaceId: string, summary: ChannelSummary): ChannelSource {
  return {
    summary,
    load: (query) =>
      channelsApi.pick({
        spaceId,
        q: query.q.trim(),
        audienceId: query.audienceId,
        platform: query.platform,
        ...(query.cursor && { cursor: query.cursor }),
      }),
    oneFromEach: async () => (await channelsApi.onePerAudience(spaceId)).channels,
    recent: async () => (await channelsApi.recent(spaceId)).channels,
  };
}

/** The source for either a ready-made list or a Space; `source` is `null` while the Space's summary loads. */
export function useChannelSource(spaceId: string | undefined, list: StaticChannel[] | undefined) {
  const [loaded, setLoaded] = useState<{ spaceId: string; summary: ChannelSummary } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (list || !spaceId) return;
    let stale = false;
    setFailed(false);
    channelsApi
      .summary(spaceId)
      .then((summary) => !stale && setLoaded({ spaceId, summary }))
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [spaceId, list, attempt]);
  const source = useMemo(() => {
    if (list) return staticSource(list);
    return spaceId && loaded?.spaceId === spaceId ? serverSource(spaceId, loaded.summary) : null;
  }, [list, spaceId, loaded]);
  return { source, failed, retry: () => setAttempt((n) => n + 1) };
}
