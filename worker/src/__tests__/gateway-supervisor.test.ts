import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  channels: { platform: 'p', monitor: 'm' },
  platformConnections: { platform: 'p', status: 's' },
  decryptSecret: (s: string) => {
    if (s === 'enc:BROKEN') throw new Error('cannot decrypt');
    return s.replace(/^enc:/, '');
  },
}));
vi.mock('drizzle-orm', () => ({
  and: (...a: unknown[]) => a.join('|'),
  eq: (_c: unknown, v: unknown) => String(v),
}));
vi.mock('../gateway/events.js', () => ({ handleDispatch: vi.fn(async () => undefined) }));

import { Supervisor, combine, loadGroups, STATE_KEY, type SupervisorDeps } from '../gateway/supervisor.js';
import type { SocketLike } from '../gateway/protocol.js';

type Conn = { id: string; meta: Record<string, string> | null };
let conns: Conn[];
let monitored: Array<{ id: string; externalId: string; platformConnectionId: string }>;
let writes: Array<{ key: string; value: Record<string, unknown> }>;
let opened: string[];
let sockets: SocketLike[];
let gateway: Awaited<ReturnType<SupervisorDeps['fetchGateway']>>;

function build() {
  const db = {
    query: {
      platformConnections: { findMany: async () => conns },
      channels: { findMany: async () => monitored },
    },
  };
  return new Supervisor({
    db: db as never,
    redis: {
      set: async (key: string, value: string) => void writes.push({ key, value: JSON.parse(value) }),
    },
    makeSocket: (url) => {
      opened.push(url);
      const s = { send: vi.fn(), close: vi.fn(), onopen: null, onmessage: null, onclose: null, onerror: null };
      sockets.push(s);
      return s;
    },
    fetchGateway: async () => gateway,
    now: () => 1000,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  conns = [];
  monitored = [];
  writes = [];
  opened = [];
  sockets = [];
  gateway = { url: 'wss://gw.test', shards: 1 };
});
afterEach(() => vi.useRealTimers());

describe('loadGroups', () => {
  it('puts connections that share a token in one group', async () => {
    conns = [
      { id: 'c1', meta: { token: 'enc:SHARED', guildId: 'G1' } },
      { id: 'c2', meta: { token: 'enc:SHARED', guildId: 'G2' } },
      { id: 'c3', meta: { token: 'enc:OWN', guildId: 'G3' } },
    ];
    const groups = await loadGroups({ query: { platformConnections: { findMany: async () => conns } } } as never);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.token === 'SHARED')?.connectionIds).toEqual(['c1', 'c2']);
  });

  it('skips webhook connections, missing tokens and tokens that cannot be decrypted', async () => {
    conns = [
      { id: 'w', meta: { token: 'enc:X', mode: 'webhook' } },
      { id: 'n', meta: null },
      { id: 'b', meta: { token: 'enc:BROKEN' } },
    ];
    expect(await loadGroups({ query: { platformConnections: { findMany: async () => conns } } } as never)).toEqual([]);
  });
});

describe('Supervisor', () => {
  it('opens one connection per token and none when there are no connections', async () => {
    const s = build();
    await s.reconcile();
    expect(opened).toEqual([]);
    conns = [
      { id: 'c1', meta: { token: 'enc:A' } },
      { id: 'c2', meta: { token: 'enc:A' } },
    ];
    await s.reconcile();
    vi.advanceTimersByTime(0);
    expect(opened).toHaveLength(1);
    await s.reconcile();
    expect(opened).toHaveLength(1);
    s.stopAll();
  });

  it('starts shards five seconds apart', async () => {
    gateway = { url: 'wss://gw.test', shards: 2 };
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    const s = build();
    await s.reconcile();
    vi.advanceTimersByTime(0);
    expect(opened).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    expect(opened).toHaveLength(2);
    s.stopAll();
  });

  it('does not open a second shard after the bot was closed before its start time', async () => {
    gateway = { url: 'wss://gw.test', shards: 2 };
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    const s = build();
    await s.reconcile();
    vi.advanceTimersByTime(0);
    s.stopAll();
    vi.advanceTimersByTime(20_000);
    expect(opened).toHaveLength(1);
  });

  it('does not open the same bot twice when a pass is still waiting on Discord', async () => {
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    const s = new Supervisor({
      db: {
        query: { platformConnections: { findMany: async () => conns }, channels: { findMany: async () => [] } },
      } as never,
      redis: { set: async () => undefined },
      makeSocket: (url) => {
        opened.push(url);
        return { send: vi.fn(), close: vi.fn(), onopen: null, onmessage: null, onclose: null, onerror: null };
      },
      fetchGateway: async () => {
        calls++;
        await slow;
        return { url: 'wss://gw.test', shards: 1 };
      },
    });
    const first = s.reconcile();
    await s.reconcile();
    release();
    await first;
    expect(calls).toBe(1);
    s.stopAll();
  });

  it('tries a stopped bot again after five minutes, for example once Message Content was switched on', async () => {
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    let clock = 1000;
    const s = new Supervisor({
      db: {
        query: { platformConnections: { findMany: async () => conns }, channels: { findMany: async () => [] } },
      } as never,
      redis: { set: async () => undefined },
      makeSocket: (url) => {
        opened.push(url);
        const sock = {
          send: vi.fn(),
          close: vi.fn(),
          onopen: null,
          onmessage: null,
          onclose: null,
          onerror: null,
        } as SocketLike;
        sockets.push(sock);
        return sock;
      },
      fetchGateway: async () => gateway,
      now: () => clock,
    });
    await s.reconcile();
    vi.advanceTimersByTime(0);
    sockets[0]!.onclose?.({ code: 4014 });
    clock += 4 * 60_000;
    await s.reconcile();
    expect(opened).toHaveLength(1);
    clock += 2 * 60_000;
    await s.reconcile();
    vi.advanceTimersByTime(0);
    expect(opened).toHaveLength(2);
    s.stopAll();
  });

  it('closes a bot whose connections are gone', async () => {
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    const s = build();
    await s.reconcile();
    vi.advanceTimersByTime(0);
    conns = [];
    await s.reconcile();
    expect(sockets[0]!.close).toHaveBeenCalled();
  });

  it('writes a state for every connection of the bot, never the token', async () => {
    conns = [
      { id: 'c1', meta: { token: 'enc:SECRET' } },
      { id: 'c2', meta: { token: 'enc:SECRET' } },
    ];
    const s = build();
    await s.reconcile();
    await s.publish();
    expect(writes.map((w) => w.key).sort()).toEqual([STATE_KEY('c1'), STATE_KEY('c2')]);
    expect(writes[0]!.value['state']).toBe('connecting');
    expect(JSON.stringify(writes)).not.toContain('SECRET');
    s.stopAll();
  });

  it('records a refused token as stopped without opening a socket', async () => {
    gateway = { failure: 'bad-token' };
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    const s = build();
    await s.reconcile();
    expect(opened).toEqual([]);
    expect(writes[0]!.value).toMatchObject({ state: 'stopped', reason: 'bad-token' });
  });

  it('tries again later when Discord could not be reached', async () => {
    gateway = { failure: 'retry' };
    conns = [{ id: 'c1', meta: { token: 'enc:A' } }];
    const s = build();
    await s.reconcile();
    gateway = { url: 'wss://gw.test', shards: 1 };
    await s.reconcile();
    vi.advanceTimersByTime(0);
    expect(opened).toHaveLength(1);
    s.stopAll();
  });

  it('never logs the token', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    conns = [{ id: 'c1', meta: { token: 'enc:SECRETTOKEN' } }];
    const s = build();
    await s.reconcile();
    vi.advanceTimersByTime(0);
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRETTOKEN');
    log.mockRestore();
    s.stopAll();
  });
});

describe('combine', () => {
  it('is live only when every shard is', () => {
    expect(combine([{ state: 'live' }, { state: 'live' }]).state).toBe('live');
    expect(combine([{ state: 'live' }, { state: 'reconnecting' }]).state).toBe('reconnecting');
    expect(combine([{ state: 'live' }, { state: 'connecting' }]).state).toBe('connecting');
  });
  it('shows a stopped shard with its reason', () => {
    expect(combine([{ state: 'live' }, { state: 'stopped', reason: 'needs-intent' }])).toEqual({
      state: 'stopped',
      reason: 'needs-intent',
    });
  });
});
