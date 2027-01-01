import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Redis } from 'ioredis';
import { createAuthStore, type AuthPersistence } from '../lib/whatsapp-linked/auth-state.js';
import { walKeys } from '../lib/whatsapp-linked/keys.js';

function memoryPersistence(): AuthPersistence & { creds: Map<string, string>; keys: Map<string, string> } {
  const creds = new Map<string, string>();
  const keys = new Map<string, string>();
  const k = (c: string, t: string, id: string) => `${c}|${t}|${id}`;
  return {
    creds,
    keys,
    getCreds: async (c) => creds.get(c) ?? null,
    putCreds: async (_o, c, enc) => void creds.set(c, enc),
    getKey: async (c, t, id) => keys.get(k(c, t, id)) ?? null,
    putKey: async (_o, c, t, id, enc) => void keys.set(k(c, t, id), enc),
    deleteKey: async (c, t, id) => void keys.delete(k(c, t, id)),
    deleteAll: async (c) => {
      creds.delete(c);
      for (const key of [...keys.keys()]) if (key.startsWith(`${c}|`)) keys.delete(key);
    },
  };
}

let redis: Redis;
beforeAll(() => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-auth-state');
  redis = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
});
afterAll(async () => {
  await redis.quit();
});

let orgId: string;
let connectionId: string;
let persistence: ReturnType<typeof memoryPersistence>;
beforeEach(() => {
  orgId = randomUUID();
  connectionId = randomUUID();
  persistence = memoryPersistence();
});

const store = () => createAuthStore({ orgId, connectionId, redis, persistence });

describe('WhatsApp linked auth state', () => {
  it('round-trips the credentials and a key, and stores only ciphertext in both places', async () => {
    const s = store();
    await s.setCreds('{"secret":"plain-creds"}');
    await s.setKey('pre-key', '7', '{"k":"plain-key"}');

    expect(await s.getCreds()).toBe('{"secret":"plain-creds"}');
    expect(await s.getKey('pre-key', '7')).toBe('{"k":"plain-key"}');

    const keys = walKeys(orgId, connectionId);
    const inRedis = [await redis.get(keys.authCreds), await redis.get(keys.authKey('pre-key', '7'))];
    const inDb = [persistence.creds.get(connectionId), [...persistence.keys.values()][0]];
    for (const stored of [...inRedis, ...inDb]) {
      expect(stored).toBeTruthy();
      expect(stored).not.toContain('plain');
    }
    await s.clear();
  });

  it('restores the session from the database after Redis is emptied, and fills Redis again', async () => {
    const s = store();
    await s.setCreds('{"a":1}');
    await s.setKey('session', 'x', '{"b":2}');
    const keys = walKeys(orgId, connectionId);
    await redis.del(keys.authCreds, keys.authKey('session', 'x'));

    expect(await s.getCreds()).toBe('{"a":1}');
    expect(await s.getKey('session', 'x')).toBe('{"b":2}');
    expect(await redis.get(keys.authCreds)).not.toBeNull();
    await s.clear();
  });

  it('never gives a session key an expiry', async () => {
    const s = store();
    await s.setCreds('{}');
    await s.setKey('pre-key', '1', '{}');
    const keys = walKeys(orgId, connectionId);
    expect(await redis.ttl(keys.authCreds)).toBe(-1);
    expect(await redis.ttl(keys.authKey('pre-key', '1'))).toBe(-1);
    await s.clear();
  });

  it('removes a key from both places when the value is null', async () => {
    const s = store();
    await s.setKey('pre-key', '1', '{}');
    await s.setKey('pre-key', '1', null);
    expect(await s.getKey('pre-key', '1')).toBeNull();
    expect(persistence.keys.size).toBe(0);
  });

  it('clears one linked number and leaves another untouched', async () => {
    const other = createAuthStore({ orgId, connectionId: randomUUID(), redis, persistence });
    const mine = store();
    await mine.setCreds('{"mine":true}');
    await other.setCreds('{"other":true}');

    await mine.clear();

    expect(await mine.getCreds()).toBeNull();
    expect(await other.getCreds()).toBe('{"other":true}');
    await other.clear();
  });

  it('still reads and writes when Redis is down', async () => {
    const broken = new Proxy({} as Redis, {
      get: () => () => Promise.reject(new Error('redis down')),
    });
    const s = createAuthStore({ orgId, connectionId, redis: broken, persistence });
    await s.setCreds('{"ok":1}');
    expect(await s.getCreds()).toBe('{"ok":1}');
    await s.setKey('pre-key', '1', '{"k":1}');
    expect(await s.getKey('pre-key', '1')).toBe('{"k":1}');
  });

  it('refuses a key that is not built from an organisation and a connection id', () => {
    expect(() => walKeys('not-a-uuid', connectionId)).toThrow();
    expect(() => walKeys(orgId, '*')).toThrow();
  });
});
