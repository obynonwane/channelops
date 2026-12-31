import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const inserted: Array<Record<string, unknown>> = [];
const stored = new Set<string>();
const connMeta: Record<string, string> = { token: 'enc:BOT', guildId: 'G1' };
let monitored: Array<Record<string, unknown>> = [];

const fakeDb = {
  query: {
    channels: { findMany: async () => monitored },
    platformConnections: { findFirst: async () => ({ meta: connMeta }) },
    monitoredMessages: {
      findFirst: async (arg: { where?: unknown }) => {
        // The duplicate check is the only lookup these tests need to answer; the cursor lookup finds nothing.
        const parts = String(arg.where ?? '').split('|');
        return parts.some((part) => stored.has(part)) ? { id: 'x' } : undefined;
      },
    },
  },
  insert: () => ({
    values: (v: Record<string, unknown>) => {
      inserted.push(v);
      return { onConflictDoNothing: async () => undefined };
    },
  }),
};

vi.mock('../db/index.js', () => ({
  createDb: () => fakeDb,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
  channels: { platform: 'platform', monitor: 'monitor' },
  platformConnections: { id: 'id' },
  monitoredMessages: {
    channelId: 'channelId',
    orgId: 'orgId',
    externalMsgId: 'externalMsgId',
    receivedAt: 'receivedAt',
  },
}));
vi.mock('../lib/ai-credits.js', () => ({
  withAiCredits: async (_d: unknown, _o: unknown, _k: unknown, fn: () => unknown) => fn(),
}));
vi.mock('drizzle-orm', () => ({
  eq: (_c: unknown, v: unknown) => String(v),
  and: (...a: unknown[]) => a.join('|'),
  desc: () => '',
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { pollDiscordChannels } from '../processors/discord-monitor.js';

const DISCORD_EPOCH = 1_420_070_400_000n;
const snowflake = (ms: number) => String((BigInt(ms) - DISCORD_EPOCH) << 22n);
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const msg = (id: string, content: string, bot = false) => ({ id, content, author: { id: 'u', username: 'sam', bot } });
const channel = (id: string) => ({
  id: `row-${id}`,
  externalId: id,
  orgId: 'org',
  platformConnectionId: 'conn',
  noiseThreshold: 'normal',
});

function route(table: Record<string, unknown>) {
  mockFetch.mockImplementation(async (url: string) => {
    const path = new URL(url).pathname.replace('/api/v10', '');
    const hit = table[path];
    return typeof hit === 'function' ? (hit as () => unknown)() : (hit ?? json({}, 404));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  inserted.length = 0;
  stored.clear();
  monitored = [];
});

describe('Discord reply watcher', () => {
  afterEach(() => vi.useRealTimers());

  it('reads voice and stage chat like a text channel', async () => {
    monitored = [channel('V1')];
    route({
      '/channels/V1': json({ type: 2 }),
      '/channels/V1/messages': json([msg('1', 'hello'), msg('2', 'from bot', true)]),
    });
    await pollDiscordChannels();
    expect(inserted.map((i) => i['externalMsgId'])).toEqual(['1']);
    expect(inserted[0]!['channelId']).toBe('row-V1');
  });

  it('reads the replies of recent active posts of a forum, stored against the forum channel', async () => {
    monitored = [channel('F1')];
    const now = Date.now();
    route({
      '/channels/F1': json({ type: 15 }),
      '/guilds/G1/threads/active': json({
        threads: [
          { id: 'P1', parent_id: 'F1', last_message_id: snowflake(now - 1000) },
          { id: 'P2', parent_id: 'OTHER', last_message_id: snowflake(now - 1000) },
          { id: 'OLD', parent_id: 'F1', last_message_id: snowflake(now - 30 * 86_400_000) },
        ],
      }),
      '/channels/P1/messages': json([msg('9', 'second'), msg('8', 'first')]),
    });
    await pollDiscordChannels();
    expect(inserted.map((i) => [i['externalMsgId'], i['channelId']])).toEqual([
      ['8', 'row-F1'],
      ['9', 'row-F1'],
    ]);
    const asked = mockFetch.mock.calls.map((c) => new URL(String(c[0])).pathname);
    expect(asked).not.toContain('/api/v10/channels/OLD/messages');
    expect(asked).not.toContain('/api/v10/channels/P2/messages');
  });

  it('reads at most 25 posts, newest first', async () => {
    monitored = [channel('F1')];
    const now = Date.now();
    const threads = Array.from({ length: 30 }, (_, i) => ({
      id: `P${i}`,
      parent_id: 'F1',
      last_message_id: snowflake(now - i * 1000),
    }));
    route({ '/channels/F1': json({ type: 16 }), '/guilds/G1/threads/active': json({ threads }) });
    await pollDiscordChannels();
    const posts = mockFetch.mock.calls
      .map((c) => new URL(String(c[0])).pathname)
      .filter((p) => p.endsWith('/messages'));
    expect(posts).toHaveLength(25);
    expect(posts[0]).toBe('/api/v10/channels/P0/messages');
    expect(posts).not.toContain('/api/v10/channels/P29/messages');
  });

  it('does not store a reply twice', async () => {
    monitored = [channel('F1')];
    stored.add('8');
    route({
      '/channels/F1': json({ type: 15 }),
      '/guilds/G1/threads/active': json({
        threads: [{ id: 'P1', parent_id: 'F1', last_message_id: snowflake(Date.now()) }],
      }),
      '/channels/P1/messages': json([msg('9', 'new'), msg('8', 'old')]),
    });
    await pollDiscordChannels();
    expect(inserted.map((i) => i['externalMsgId'])).toEqual(['9']);
  });

  it('waits out a rate limit once and then reads', async () => {
    vi.useFakeTimers();
    monitored = [channel('T1')];
    let calls = 0;
    route({
      '/channels/T1': json({ type: 0 }),
      '/channels/T1/messages': () => (++calls === 1 ? json({ retry_after: 0.5 }, 429) : json([msg('5', 'hi')])),
    });
    const run = pollDiscordChannels();
    await vi.advanceTimersByTimeAsync(1000);
    await run;
    expect(inserted.map((i) => i['externalMsgId'])).toEqual(['5']);
  });

  it('keeps going to the next channel when one fails', async () => {
    monitored = [channel('A'), channel('B')];
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    route({
      '/channels/A': json({ type: 0 }),
      '/channels/A/messages': json({}, 500),
      '/channels/B': json({ type: 0 }),
      '/channels/B/messages': json([msg('7', 'ok')]),
    });
    await pollDiscordChannels();
    expect(inserted.map((i) => i['channelId'])).toEqual(['row-B']);
  });

  it('pages back through a busy post until it reaches a message already stored', async () => {
    monitored = [channel('FP')];
    stored.add('40');
    const page = (from: number, count: number) =>
      Array.from({ length: count }, (_, k) => msg(String(from - k), `m${from - k}`));
    mockFetch.mockImplementation(async (url: string) => {
      const u = new URL(url);
      const path = u.pathname.replace('/api/v10', '');
      if (path === '/channels/FP') return json({ type: 15 });
      if (path === '/guilds/G1/threads/active')
        return json({ threads: [{ id: 'PB', parent_id: 'FP', last_message_id: snowflake(Date.now()) }] });
      return u.searchParams.get('before') ? json(page(60, 50).slice(0, 50)) : json(page(110, 50));
    });
    await pollDiscordChannels();
    const asked = mockFetch.mock.calls.filter((c) => String(c[0]).includes('/channels/PB/messages')).length;
    expect(asked).toBe(2);
    expect(inserted).toHaveLength(99);
    expect(inserted[0]!['externalMsgId']).toBe('11');
  });

  it('keeps noise as ignored on a strict channel, so it is not classified again', async () => {
    monitored = [{ ...channel('S1'), noiseThreshold: 'strict' }];
    route({ '/channels/S1': json({ type: 0 }), '/channels/S1/messages': json([msg('3', 'lol')]) });
    await pollDiscordChannels();
    expect(inserted.map((i) => [i['externalMsgId'], i['status']])).toEqual([['3', 'ignored']]);
  });

  it('stores a text channel batch oldest first', async () => {
    monitored = [channel('O1')];
    route({
      '/channels/O1': json({ type: 0 }),
      '/channels/O1/messages': json([msg('30', 'c'), msg('20', 'b'), msg('10', 'a')]),
    });
    await pollDiscordChannels();
    expect(inserted.map((i) => i['externalMsgId'])).toEqual(['10', '20', '30']);
  });

  it('skips a channel whose kind cannot be read instead of guessing a text channel', async () => {
    monitored = [channel('U1')];
    route({ '/channels/U1': json({}, 500) });
    await pollDiscordChannels();
    expect(mockFetch.mock.calls.map((c) => new URL(String(c[0])).pathname)).toEqual(['/api/v10/channels/U1']);
  });

  it('asks for the active posts once for several forum channels of one server', async () => {
    monitored = [channel('FA'), channel('FB')];
    route({
      '/channels/FA': json({ type: 15 }),
      '/channels/FB': json({ type: 15 }),
      '/guilds/G1/threads/active': json({ threads: [] }),
    });
    await pollDiscordChannels();
    const guildCalls = mockFetch.mock.calls.filter((c) => String(c[0]).includes('/threads/active'));
    expect(guildCalls).toHaveLength(1);
  });
});
