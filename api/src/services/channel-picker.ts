import type { Db } from '../db/index.js';
import type { ChannelEnv } from '../types/index.js';
import {
  channelsWithAudienceIds,
  pickChannels,
  recentChannels,
  summariseChannels,
  type PickCursor,
  type PickFilter,
} from '../repositories/channel-picker.js';

export const PICK_PAGE_SIZE = 50;
export const PICK_MAX_PAGE_SIZE = 100;
export const RECENT_CHANNEL_COUNT = 8;
export const RECENT_CHANNEL_DAYS = 30;

export function encodeCursor(cursor: PickCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCursor(text: string): PickCursor | undefined {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const { name, id } = parsed as Record<string, unknown>;
    return typeof name === 'string' && typeof id === 'string' ? { name, id } : undefined;
  } catch {
    return undefined;
  }
}

export async function pickPage(
  db: Db,
  orgId: string,
  spaceId: string,
  filter: PickFilter,
  page: { limit: number; cursor?: string | undefined },
) {
  const after = page.cursor ? decodeCursor(page.cursor) : undefined;
  if (page.cursor && !after) return 'bad_cursor' as const;
  const result = await pickChannels(db, orgId, spaceId, filter, { limit: page.limit, after });
  const last = result.channels[result.channels.length - 1];
  return {
    channels: result.channels.map(({ sortName: _sortName, ...channel }) => channel),
    total: result.total,
    nextCursor: result.hasMore && last ? encodeCursor({ name: last.sortName, id: last.id }) : null,
  };
}

export const channelSummary = (db: Db, orgId: string, spaceId: string, env: ChannelEnv) =>
  summariseChannels(db, orgId, spaceId, env);

export async function recentlyUsed(db: Db, orgId: string, spaceId: string, env: ChannelEnv) {
  const since = new Date(Date.now() - RECENT_CHANNEL_DAYS * 86_400_000);
  const rows = await recentChannels(db, orgId, spaceId, env, { since, limit: RECENT_CHANNEL_COUNT });
  return rows.map(({ id, name, platform }) => ({ id, name, platform }));
}

/** One channel for each audience, preferring a channel that covers several audiences at once. */
export async function onePerAudience(db: Db, orgId: string, spaceId: string, env: ChannelEnv) {
  const all = await channelsWithAudienceIds(db, orgId, spaceId, env);
  const covered = new Set<string>();
  const chosen: { id: string; name: string }[] = [];
  const audienceIds = [...new Set(all.flatMap((c) => c.audienceIds))];
  for (const audienceId of audienceIds) {
    if (covered.has(audienceId)) continue;
    const candidates = all.filter((c) => c.audienceIds.includes(audienceId));
    const gain = (c: (typeof all)[number]) => c.audienceIds.filter((a) => !covered.has(a)).length;
    const best = candidates.reduce((a, b) => (gain(b) > gain(a) ? b : a));
    chosen.push({ id: best.id, name: best.name });
    for (const a of best.audienceIds) covered.add(a);
  }
  return chosen;
}
