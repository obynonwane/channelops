import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  connectionsToPoll,
  forgetPolledForTests,
  gatewayEnabled,
  liveConnections,
  safetyNetMs,
} from '../lib/discord-gateway-live.js';

const store = (states: Record<string, string | Error>) => ({
  get: async (key: string) => {
    const v = states[key.replace('discord-gateway:state:', '')];
    if (v instanceof Error) throw v;
    return v ?? null;
  },
});
const live = JSON.stringify({ state: 'live' });

beforeEach(() => {
  forgetPolledForTests();
  vi.unstubAllEnvs();
});

describe('settings', () => {
  it('is off unless DISCORD_GATEWAY_ENABLED is true', () => {
    expect(gatewayEnabled({})).toBe(false);
    expect(gatewayEnabled({ DISCORD_GATEWAY_ENABLED: 'true' })).toBe(true);
  });
  it('defaults the safety net to 5 minutes and never goes under 30 seconds', () => {
    expect(safetyNetMs({})).toBe(300_000);
    expect(safetyNetMs({ DISCORD_POLL_EVERY_MS: '600000' })).toBe(600_000);
    expect(safetyNetMs({ DISCORD_POLL_EVERY_MS: '1000' })).toBe(300_000);
  });
});

describe('liveConnections', () => {
  it('counts only connections reported live, and treats a Redis error as not live', async () => {
    const got = await liveConnections(
      ['a', 'b', 'c', 'd'],
      store({ a: live, b: JSON.stringify({ state: 'reconnecting' }), c: new Error('down') }),
    );
    expect([...got]).toEqual(['a']);
  });
});

describe('connectionsToPoll', () => {
  it('polls everything while the Gateway is off', async () => {
    expect([...(await connectionsToPoll(['a', 'b'], 1000))]).toEqual(['a', 'b']);
  });

  it('polls a live connection only once per safety-net interval, and the others every time', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const s = store({ a: live });
    expect([...(await connectionsToPoll(['a', 'b'], 1_000_000, s))]).toEqual(['a', 'b']);
    expect([...(await connectionsToPoll(['a', 'b'], 1_030_000, s))]).toEqual(['b']);
    expect([...(await connectionsToPoll(['a', 'b'], 1_300_000, s))]).toEqual(['a', 'b']);
  });

  it('polls every connection when the live state cannot be read', async () => {
    vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
    const s = store({ a: new Error('down') });
    expect([...(await connectionsToPoll(['a'], 1_000_000, s))]).toEqual(['a']);
    expect([...(await connectionsToPoll(['a'], 1_030_000, s))]).toEqual(['a']);
  });
});
