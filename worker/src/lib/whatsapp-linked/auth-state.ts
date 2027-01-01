import { and, eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { whatsappLinkedKeys, whatsappLinkedSessions } from '../../db/schema.js';
import type { createDb } from '../../db/client.js';
import { decryptSecret, encryptSecret } from '../../db/lib/secrets.js';
import { walKeys } from './keys.js';

type Db = ReturnType<typeof createDb>;

/** The durable side: PostgreSQL holds the encrypted session, so it survives a restart and a loss of Redis. */
export interface AuthPersistence {
  getCreds(connectionId: string): Promise<string | null>;
  putCreds(orgId: string, connectionId: string, enc: string): Promise<void>;
  getKey(connectionId: string, type: string, id: string): Promise<string | null>;
  putKey(orgId: string, connectionId: string, type: string, id: string, enc: string): Promise<void>;
  deleteKey(connectionId: string, type: string, id: string): Promise<void>;
  deleteAll(connectionId: string): Promise<void>;
}

export function createPgPersistence(db: Db): AuthPersistence {
  const ensureSession = (orgId: string, connectionId: string) =>
    db.insert(whatsappLinkedSessions).values({ connectionId, orgId }).onConflictDoNothing();
  const keyMatch = (connectionId: string, type: string, id: string) =>
    and(
      eq(whatsappLinkedKeys.connectionId, connectionId),
      eq(whatsappLinkedKeys.type, type),
      eq(whatsappLinkedKeys.keyId, id),
    );
  return {
    async getCreds(connectionId) {
      const row = await db.query.whatsappLinkedSessions.findFirst({
        where: eq(whatsappLinkedSessions.connectionId, connectionId),
        columns: { credsEnc: true },
      });
      return row?.credsEnc ?? null;
    },
    async putCreds(orgId, connectionId, enc) {
      await ensureSession(orgId, connectionId);
      await db
        .update(whatsappLinkedSessions)
        .set({ credsEnc: enc, updatedAt: new Date() })
        .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    },
    async getKey(connectionId, type, id) {
      const row = await db.query.whatsappLinkedKeys.findFirst({
        where: keyMatch(connectionId, type, id),
        columns: { valueEnc: true },
      });
      return row?.valueEnc ?? null;
    },
    async putKey(orgId, connectionId, type, id, enc) {
      await ensureSession(orgId, connectionId);
      await db
        .insert(whatsappLinkedKeys)
        .values({ connectionId, orgId, type, keyId: id, valueEnc: enc })
        .onConflictDoUpdate({
          target: [whatsappLinkedKeys.connectionId, whatsappLinkedKeys.type, whatsappLinkedKeys.keyId],
          set: { valueEnc: enc },
        });
    },
    async deleteKey(connectionId, type, id) {
      await db.delete(whatsappLinkedKeys).where(keyMatch(connectionId, type, id));
    },
    async deleteAll(connectionId) {
      await db.delete(whatsappLinkedKeys).where(eq(whatsappLinkedKeys.connectionId, connectionId));
      await db
        .update(whatsappLinkedSessions)
        .set({ credsEnc: null, updatedAt: new Date() })
        .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    },
  };
}

export interface AuthStore {
  getCreds(): Promise<string | null>;
  setCreds(value: string): Promise<void>;
  getKey(type: string, id: string): Promise<string | null>;
  /** A `null` value removes the key. */
  setKey(type: string, id: string, value: string | null): Promise<void>;
  clear(): Promise<void>;
}

/**
 * The session of one linked number. Values arrive already serialised by the engine and are encrypted here. PostgreSQL is
 * written first and is the source of truth; Redis is a cache written after it, and a key in it never has an expiry.
 */
export function createAuthStore(opts: {
  orgId: string;
  connectionId: string;
  redis: Redis;
  persistence: AuthPersistence;
}): AuthStore {
  const { orgId, connectionId, redis, persistence } = opts;
  const keys = walKeys(orgId, connectionId);

  const cacheSet = async (key: string, enc: string) => {
    await redis.set(key, enc).catch(() => undefined);
  };

  async function read(cacheKey: string, fromDb: () => Promise<string | null>): Promise<string | null> {
    const cached = await redis.get(cacheKey).catch(() => null);
    if (cached !== null) return decryptSecret(cached);
    const stored = await fromDb();
    if (stored === null) return null;
    await cacheSet(cacheKey, stored);
    return decryptSecret(stored);
  }

  async function clearCache(): Promise<void> {
    let cursor = '0';
    do {
      const page = await redis.scan(cursor, 'MATCH', keys.authPattern, 'COUNT', 200).catch(() => null);
      if (!page) return;
      cursor = page[0];
      if (page[1].length > 0) await redis.del(...page[1]).catch(() => undefined);
    } while (cursor !== '0');
  }

  return {
    getCreds: () => read(keys.authCreds, () => persistence.getCreds(connectionId)),
    async setCreds(value) {
      const enc = encryptSecret(value);
      await persistence.putCreds(orgId, connectionId, enc);
      await cacheSet(keys.authCreds, enc);
    },
    getKey: (type, id) => read(keys.authKey(type, id), () => persistence.getKey(connectionId, type, id)),
    async setKey(type, id, value) {
      if (value === null) {
        await persistence.deleteKey(connectionId, type, id);
        await redis.del(keys.authKey(type, id)).catch(() => undefined);
        return;
      }
      const enc = encryptSecret(value);
      await persistence.putKey(orgId, connectionId, type, id, enc);
      await cacheSet(keys.authKey(type, id), enc);
    },
    async clear() {
      await persistence.deleteAll(connectionId);
      await clearCache();
    },
  };
}
