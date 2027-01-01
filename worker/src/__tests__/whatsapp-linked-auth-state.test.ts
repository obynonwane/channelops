import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Redis } from 'ioredis';
import { createAuthStore, createPgPersistence, type AuthPersistence } from '../lib/whatsapp-linked/auth-state.js';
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

afterEach(async () => {
  const found = await redis.keys(`wal:${orgId}:*`);
  if (found.length > 0) await redis.del(...found);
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
  it('refuses to start without the encryption secret', () => {
    vi.stubEnv('BETTER_AUTH_SECRET', '');
    expect(() => store()).toThrow(/BETTER_AUTH_SECRET/);
    vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-auth-state');
  });

  it('reads from the database, not a stale cached value, after a cache write fails', async () => {
    const s = store();
    await s.setCreds('{"v":1}');
    const failing = new Proxy(redis, {
      get: (target, prop) =>
        prop === 'set' ? () => Promise.reject(new Error('redis error')) : (target as never)[prop as never],
    });
    const degraded = createAuthStore({ orgId, connectionId, redis: failing, persistence });
    await degraded.setCreds('{"v":2}');
    expect(await degraded.getCreds()).toBe('{"v":2}');
  });

  it('falls back to the database when a cached value cannot be decrypted', async () => {
    const s = store();
    await s.setCreds('{"real":true}');
    await redis.set(walKeys(orgId, connectionId).authCreds, 'not:valid:ciphertext');
    expect(await s.getCreds()).toBe('{"real":true}');
  });

  it('does not bring a cleared session back from Redis when the Redis sweep fails', async () => {
    const s = store();
    await s.setCreds('{"x":1}');
    const failing = new Proxy(redis, {
      get: (target, prop) =>
        prop === 'scan' ? () => Promise.reject(new Error('redis error')) : (target as never)[prop as never],
    });
    const degraded = createAuthStore({ orgId, connectionId, redis: failing, persistence });
    await degraded.clear();
    expect(await degraded.getCreds()).toBeNull();
  });

  it('drops the cache when a session starts, so the next read comes from the database', async () => {
    const s = store();
    await s.setCreds('{"fresh":true}');
    await redis.set(walKeys(orgId, connectionId).authCreds, 'stale');
    await s.resetCache();
    expect(await s.getCreds()).toBe('{"fresh":true}');
  });
});

describe('createPgPersistence', () => {
  const inserts: unknown[] = [];
  const fakeDb = (connOrg: string | null) =>
    ({
      query: {
        platformConnections: { findFirst: vi.fn().mockResolvedValue(connOrg ? { orgId: connOrg } : undefined) },
      },
      insert: () => ({
        values: (v: unknown) => ({
          onConflictDoNothing: async () => void inserts.push(v),
          onConflictDoUpdate: async () => void inserts.push(v),
        }),
      }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
    }) as never;

  beforeEach(() => {
    inserts.length = 0;
  });

  it('refuses a session row for a connection that belongs to another organisation', async () => {
    const p = createPgPersistence(fakeDb(randomUUID()));
    await expect(p.putCreds(orgId, connectionId, 'enc')).rejects.toThrow(/does not belong/);
    expect(inserts).toHaveLength(0);
  });

  it('refuses a connection that does not exist', async () => {
    const p = createPgPersistence(fakeDb(null));
    await expect(p.putKey(orgId, connectionId, 'pre-key', '1', 'enc')).rejects.toThrow(/does not belong/);
  });

  it('checks the connection once and then writes without asking again', async () => {
    const db = fakeDb(orgId);
    const p = createPgPersistence(db);
    await p.putCreds(orgId, connectionId, 'a');
    await p.putCreds(orgId, connectionId, 'b');
    const findFirst = (db as unknown as { query: { platformConnections: { findFirst: ReturnType<typeof vi.fn> } } })
      .query.platformConnections.findFirst;
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('checks the connection again and retries once when a write fails after the session row was removed', async () => {
    let calls = 0;
    const db = {
      query: { platformConnections: { findFirst: vi.fn().mockResolvedValue({ orgId }) } },
      insert: () => ({
        values: () => ({
          onConflictDoNothing: async () => undefined,
          onConflictDoUpdate: async () => {
            calls += 1;
            if (calls === 2) throw new Error('foreign key violation');
          },
        }),
      }),
    } as never;
    const p = createPgPersistence(db);
    await p.putKey(orgId, connectionId, 'pre-key', '1', 'a');
    await p.putKey(orgId, connectionId, 'pre-key', '2', 'b');
    expect(calls).toBe(3);
    const findFirst = (db as unknown as { query: { platformConnections: { findFirst: ReturnType<typeof vi.fn> } } })
      .query.platformConnections.findFirst;
    expect(findFirst).toHaveBeenCalledTimes(2);
  });
});
