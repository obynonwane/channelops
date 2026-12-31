import { describe, it, expect, beforeEach, vi } from 'vitest';
import { gatewayStates, judge, type StateStore } from '../services/discord-gateway-state.js';

const MIN = 60_000;
const NOW = 10_000_000;

function fakeStore(initial: Record<string, string> = {}): StateStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v, _m, _s, _nx) => {
      if (!data.has(k)) data.set(k, v);
    },
    expire: async () => undefined,
    del: async (k) => void data.delete(k),
  };
}
const rec = (r: Record<string, unknown>) => JSON.stringify(r);

beforeEach(() => vi.unstubAllEnvs());

describe('judge', () => {
  it('says live for a live feed', () => {
    expect(judge({ state: 'live', since: 1 }, null, NOW)).toBe('live');
  });
  it('says needs-intent at once when Message Content is off', () => {
    expect(judge({ state: 'stopped', reason: 'needs-intent', since: NOW }, null, NOW)).toBe('needs-intent');
  });
  it('says nothing for a feed that has not been down for 10 minutes', () => {
    expect(judge({ state: 'reconnecting', since: NOW - 9 * MIN }, null, NOW)).toBeUndefined();
  });
  it('says down once it has been not live for 10 minutes', () => {
    expect(judge({ state: 'reconnecting', since: NOW - 10 * MIN }, null, NOW)).toBe('down');
    expect(judge({ state: 'stopped', reason: 'bad-token', since: NOW - 11 * MIN }, null, NOW)).toBe('down');
  });
  it('judges a missing record by when it was first missed', () => {
    expect(judge(null, NOW - 5 * MIN, NOW)).toBeUndefined();
    expect(judge(null, NOW - 10 * MIN, NOW)).toBe('down');
    expect(judge(null, null, NOW)).toBeUndefined();
  });
});

describe('gatewayStates', () => {
  it('gives no states when the Gateway is switched off', async () => {
    const store = fakeStore({ 'discord-gateway:state:a': rec({ state: 'live' }) });
    expect((await gatewayStates(['a'], NOW, store)).size).toBe(0);
  });

  it('reads the state of each connection', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const store = fakeStore({
      'discord-gateway:state:a': rec({ state: 'live', since: NOW }),
      'discord-gateway:state:b': rec({ state: 'stopped', reason: 'needs-intent', since: NOW }),
      'discord-gateway:state:c': rec({ state: 'reconnecting', since: NOW - 20 * MIN }),
      'discord-gateway:state:d': rec({ state: 'connecting', since: NOW - MIN }),
    });
    const got = await gatewayStates(['a', 'b', 'c', 'd'], NOW, store);
    expect(Object.fromEntries(got)).toEqual({ a: 'live', b: 'needs-intent', c: 'down' });
  });

  it('notes when a missing record was first seen, then says down after 10 minutes', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const store = fakeStore();
    expect((await gatewayStates(['a'], NOW, store)).size).toBe(0);
    expect(store.data.get('discord-gateway:missing:a')).toBe(String(NOW));
    expect((await gatewayStates(['a'], NOW + 9 * MIN, store)).size).toBe(0);
    expect((await gatewayStates(['a'], NOW + 10 * MIN, store)).get('a')).toBe('down');
  });

  it('forgets the missing note once the record is back', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const store = fakeStore({
      'discord-gateway:missing:a': String(NOW - 30 * MIN),
      'discord-gateway:state:a': rec({ state: 'live' }),
    });
    expect((await gatewayStates(['a'], NOW, store)).get('a')).toBe('live');
    expect(store.data.has('discord-gateway:missing:a')).toBe(false);
  });

  it('gives no note when Redis fails', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const broken: StateStore = {
      get: async () => {
        throw new Error('down');
      },
      set: async () => undefined,
      expire: async () => undefined,
      del: async () => undefined,
    };
    expect((await gatewayStates(['a'], NOW, broken)).size).toBe(0);
  });

  it('loses only the connection whose lookup failed', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const store = fakeStore({
      'discord-gateway:state:a': rec({ state: 'stopped', reason: 'needs-intent', since: NOW }),
      'discord-gateway:state:b': '{not json',
    });
    const got = await gatewayStates(['a', 'b'], NOW, store);
    expect(Object.fromEntries(got)).toEqual({ a: 'needs-intent' });
  });

  it('keeps the first-missed time alive while the record stays missing', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const store = fakeStore();
    const expire = vi.spyOn(store, 'expire');
    await gatewayStates(['a'], NOW, store);
    await gatewayStates(['a'], NOW + MIN, store);
    expect(expire).toHaveBeenCalledWith('discord-gateway:missing:a', 86_400);
  });
});
