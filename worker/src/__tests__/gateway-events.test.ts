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

let confirmImpl: (input: { token: string; userId: string; name: string }) => Promise<string>;
vi.mock('../services/discord-confirm.js', async (orig) => ({
  ...(await orig<typeof import('../services/discord-confirm.js')>()),
  recordConfirmation: (_db: unknown, input: { token: string; userId: string; name: string }) => confirmImpl(input),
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

describe('INTERACTION_CREATE (Confirm button)', () => {
  const press = (over: Record<string, unknown> = {}) => ({
    id: 'i1',
    token: 'itok',
    type: 3,
    guild_id: 'G1',
    data: { custom_id: 'confirm:tok123' },
    member: { nick: null, user: { id: 'u1', username: 'ada', global_name: 'Ada' } },
    ...over,
  });
  const reply = () =>
    JSON.parse((mockFetch.mock.calls[0]![1] as RequestInit).body as string) as {
      type: number;
      data: { content: string; flags: number };
    };

  beforeEach(() => {
    mockFetch.mockResolvedValue({ ok: true });
    confirmImpl = async () => 'Thanks, you are confirmed.';
  });

  it('records the person and answers them privately at the interaction callback', async () => {
    const seen: unknown[] = [];
    confirmImpl = async (input) => (seen.push(input), 'Thanks, you are confirmed.');
    await handleDispatch(ctx(), 'INTERACTION_CREATE', press());
    expect(seen).toEqual([{ token: 'tok123', userId: 'u1', name: 'Ada' }]);
    expect(mockFetch.mock.calls[0]![0]).toBe('https://discord.com/api/v10/interactions/i1/itok/callback');
    expect(reply()).toEqual({ type: 4, data: { content: 'Thanks, you are confirmed.', flags: 64 } });
  });

  it.each([
    ['another kind of interaction', { type: 2 }],
    ['a button that is not Confirm', { data: { custom_id: 'other:1' } }],
    ['a bot pressing', { member: { user: { id: 'b', username: 'bot', bot: true } } }],
    ['a press with no person', { member: undefined }],
  ])('ignores %s without answering', async (_n, over) => {
    const seen: unknown[] = [];
    confirmImpl = async (input) => (seen.push(input), 'x');
    await handleDispatch(ctx(), 'INTERACTION_CREATE', press(over));
    expect(seen).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('asks a person in a server not loaded yet to press again, and stores nothing', async () => {
    const seen: unknown[] = [];
    confirmImpl = async (input) => (seen.push(input), 'x');
    await handleDispatch(ctx(), 'INTERACTION_CREATE', press({ guild_id: 'G2' }));
    expect(seen).toEqual([]);
    expect(reply().data.content).toBe('Something went wrong. Please press Confirm again.');
  });

  it('shows the retry message when storing fails', async () => {
    confirmImpl = async () => {
      throw new Error('db down');
    };
    await handleDispatch(ctx(), 'INTERACTION_CREATE', press());
    expect(reply().data.content).toBe('Something went wrong. Please press Confirm again.');
  });

  it('answers with the retry message when storing takes longer than 2.5 seconds', async () => {
    vi.useFakeTimers();
    try {
      confirmImpl = () => new Promise(() => {});
      const done = handleDispatch(ctx(), 'INTERACTION_CREATE', press());
      await vi.advanceTimersByTimeAsync(2600);
      await done;
      expect(reply().data.content).toBe('Something went wrong. Please press Confirm again.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not stop the process when Discord refuses the answer, and logs no name or token', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch.mockResolvedValue({ ok: false, status: 404 });
    await expect(handleDispatch(ctx(), 'INTERACTION_CREATE', press())).resolves.toBeUndefined();
    const text = JSON.stringify(log.mock.calls);
    expect(text).not.toContain('Ada');
    expect(text).not.toContain('tok123');
    expect(text).not.toContain('itok');
    log.mockRestore();
  });
});
