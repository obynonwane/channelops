import { describe, it, expect, vi, beforeEach } from 'vitest';

const stored: Array<{ channelId: string; ids: string[] }> = [];
const marked: string[] = [];
vi.mock('../db/index.js', () => ({
  announcementAcks: { announcementId: 'a', channelId: 'c', status: 's', acknowledgedAt: 'at' },
  deliveryLog: { messageId: 'm' },
}));
vi.mock('drizzle-orm', () => ({
  and: (...a: unknown[]) => a.join('|'),
  eq: (_c: unknown, v: unknown) => String(v),
  isNull: () => 'null',
}));
vi.mock('../services/discord-ingest.js', () => ({
  storeMessages: async (_db: unknown, ch: { id: string }, msgs: Array<{ id: string }>) =>
    void stored.push({ channelId: ch.id, ids: msgs.map((m) => m.id) }),
}));
vi.mock('../services/ack-mark.js', () => ({
  markAcknowledged: async (_db: unknown, ackId: string) => void marked.push(ackId),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { handleDispatch, type BotContext } from '../gateway/events.js';

let delivery: { announcementId: string; channelId: string } | undefined;
let acks: Array<{ id: string; announcementId: string }>;

function ctx(): BotContext {
  return {
    db: {
      query: {
        deliveryLog: { findFirst: async () => delivery },
        announcementAcks: { findMany: async () => acks },
      },
    } as unknown as BotContext['db'],
    botToken: 'T',
    channels: new Map([
      ['100', [{ id: 'ch-100' } as never]],
      ['500', [{ id: 'forum-500' } as never]],
      ['600', [{ id: 'org-a-600' } as never, { id: 'org-b-600' } as never]],
    ]),
    guildIds: new Set(['G1']),
    botUserId: 'BOT',
    parents: new Map(),
  };
}

const person = { id: 'u1', username: 'Ada' };
const message = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  channel_id: '100',
  guild_id: 'G1',
  content: 'hello',
  author: person,
  ...over,
});

beforeEach(() => {
  stored.length = 0;
  marked.length = 0;
  mockFetch.mockReset();
  delivery = undefined;
  acks = [];
});

describe('MESSAGE_CREATE', () => {
  it('stores a reply in a monitored channel', async () => {
    await handleDispatch(ctx(), 'MESSAGE_CREATE', message());
    expect(stored).toEqual([{ channelId: 'ch-100', ids: ['m1'] }]);
  });

  it.each([
    ['a bot', { author: { id: 'b', username: 'Bot', bot: true } }],
    ['an empty message', { content: '' }],
    ['an unmonitored channel in another server', { channel_id: '999', guild_id: 'G2' }],
  ])('ignores %s', async (_n, over) => {
    await handleDispatch(ctx(), 'MESSAGE_CREATE', message(over));
    expect(stored).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('stores the reply once for each organisation watching the same channel', async () => {
    await handleDispatch(ctx(), 'MESSAGE_CREATE', message({ channel_id: '600' }));
    expect(stored.map((s) => s.channelId)).toEqual(['org-a-600', 'org-b-600']);
  });

  it('stores a forum post reply against the forum, and looks the parent up once', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ parent_id: '500' }) });
    const c = ctx();
    await handleDispatch(c, 'MESSAGE_CREATE', message({ id: 'p1', channel_id: '777' }));
    await handleDispatch(c, 'MESSAGE_CREATE', message({ id: 'p2', channel_id: '777' }));
    expect(stored).toEqual([
      { channelId: 'forum-500', ids: ['p1'] },
      { channelId: 'forum-500', ids: ['p2'] },
    ]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('remembers that an unmonitored channel has no monitored parent', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const c = ctx();
    await handleDispatch(c, 'MESSAGE_CREATE', message({ channel_id: '888' }));
    await handleDispatch(c, 'MESSAGE_CREATE', message({ channel_id: '888' }));
    expect(stored).toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('does not remember a failed lookup', async () => {
    mockFetch.mockResolvedValue({ ok: false });
    const c = ctx();
    await handleDispatch(c, 'MESSAGE_CREATE', message({ channel_id: '888' }));
    await handleDispatch(c, 'MESSAGE_CREATE', message({ channel_id: '888' }));
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('logs a storing failure and carries on without throwing', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockFetch.mockRejectedValue(new Error('network'));
    await expect(handleDispatch(ctx(), 'MESSAGE_CREATE', message({ channel_id: '888' }))).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('MESSAGE_REACTION_ADD', () => {
  const reaction = (over: Record<string, unknown> = {}) => ({
    guild_id: 'G1',
    user_id: 'u1',
    message_id: 'sent-1',
    emoji: { name: '✅' },
    ...over,
  });

  beforeEach(() => {
    delivery = { announcementId: 'ann', channelId: 'ch-100' };
    acks = [{ id: 'ack1', announcementId: 'ann' }];
  });

  it('marks the pending confirmation of a sent message', async () => {
    await handleDispatch(ctx(), 'MESSAGE_REACTION_ADD', reaction());
    expect(marked).toEqual(['ack1']);
  });

  it.each([
    ['another emoji', { emoji: { name: '👍' } }],
    ['the bot itself', { user_id: 'BOT' }],
    ['another bot', { member: { user: { bot: true } } }],
    ['a server this bot has no connection to', { guild_id: 'G9' }],
  ])('ignores %s', async (_n, over) => {
    await handleDispatch(ctx(), 'MESSAGE_REACTION_ADD', reaction(over));
    expect(marked).toEqual([]);
  });

  it('ignores a message that was not sent by ChannelOps', async () => {
    delivery = undefined;
    await handleDispatch(ctx(), 'MESSAGE_REACTION_ADD', reaction());
    expect(marked).toEqual([]);
  });

  it('marks nothing when no confirmation is pending', async () => {
    acks = [];
    await handleDispatch(ctx(), 'MESSAGE_REACTION_ADD', reaction());
    expect(marked).toEqual([]);
  });
});

describe('READY', () => {
  it('keeps the bot user id so its own reactions are skipped', async () => {
    const c = ctx();
    c.botUserId = null;
    await handleDispatch(c, 'READY', { user: { id: 'B2' } });
    expect(c.botUserId).toBe('B2');
  });
});
