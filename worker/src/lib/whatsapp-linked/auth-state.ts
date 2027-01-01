import { and, eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { platformConnections, whatsappLinkedKeys, whatsappLinkedSessions } from '../../db/schema.js';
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
  const verified = new Set<string>();
  /** The session row takes its organisation from the connection, and a caller that names another organisation is refused. */
  async function ensureSession(orgId: string, connectionId: string): Promise<void> {
    if (verified.has(connectionId)) return;
    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, connectionId),
      columns: { orgId: true },
    });
    if (!conn || conn.orgId !== orgId) throw new Error('The connection does not belong to this organisation');
    await db.insert(whatsappLinkedSessions).values({ connectionId, orgId }).onConflictDoNothing();
    verified.add(connectionId);
  }
  /** A write that fails may mean the session row was removed, so the row is checked again and the write tried once more. */
  async function withSession(orgId: string, connectionId: string, write: () => Promise<unknown>): Promise<void> {
    await ensureSession(orgId, connectionId);
    try {
      await write();
    } catch {
      verified.delete(connectionId);
      await ensureSession(orgId, connectionId);
      await write();
    }
  }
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
      await withSession(orgId, connectionId, () =>
        db
          .insert(whatsappLinkedSessions)
          .values({ connectionId, orgId, credsEnc: enc })
          .onConflictDoUpdate({
            target: whatsappLinkedSessions.connectionId,
            set: { credsEnc: enc, updatedAt: new Date() },
          }),
      );
    },
    async getKey(connectionId, type, id) {
      const row = await db.query.whatsappLinkedKeys.findFirst({
        where: keyMatch(connectionId, type, id),
        columns: { valueEnc: true },
      });
      return row?.valueEnc ?? null;
    },
    async putKey(orgId, connectionId, type, id, enc) {
      await withSession(orgId, connectionId, () =>
        db
          .insert(whatsappLinkedKeys)
          .values({ connectionId, orgId, type, keyId: id, valueEnc: enc })
          .onConflictDoUpdate({
            target: [whatsappLinkedKeys.connectionId, whatsappLinkedKeys.type, whatsappLinkedKeys.keyId],
            set: { valueEnc: enc },
          }),
      );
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
  /** Drops every cached value, so the next read comes from PostgreSQL. Called when a session starts. */
  resetCache(): Promise<void>;
}

/**
 * The session of one linked number. Values arrive already serialised by the engine and are encrypted here. PostgreSQL is
 * written first and is the source of truth; Redis is a cache written after it, and a key in it never has an expiry.
 * When a cache write or delete fails the cache can no longer be trusted, so reads go to PostgreSQL until the process restarts.
 */
export function createAuthStore(opts: {
  orgId: string;
  connectionId: string;
  redis: Redis;
  persistence: AuthPersistence;
}): AuthStore {
  if (!process.env['BETTER_AUTH_SECRET']) {
    throw new Error('BETTER_AUTH_SECRET is empty: a WhatsApp session would be stored under a key anyone can derive');
  }
  const { orgId, connectionId, redis, persistence } = opts;
  const keys = walKeys(orgId, connectionId);
  let cacheTrusted = true;

  async function cacheOp(op: () => Promise<unknown>): Promise<void> {
    await op().catch(() => {
      cacheTrusted = false;
    });
  }

  async function read(cacheKey: string, fromDb: () => Promise<string | null>): Promise<string | null> {
    if (cacheTrusted) {
      const cached = await redis.get(cacheKey).catch(() => null);
      if (cached !== null) {
        try {
          return decryptSecret(cached);
        } catch {
          await cacheOp(() => redis.del(cacheKey));
        }
      }
    }
    const stored = await fromDb();
    if (stored === null) return null;
    if (cacheTrusted) await cacheOp(() => redis.set(cacheKey, stored));
    return decryptSecret(stored);
  }

  async function sweepCache(): Promise<void> {
    let cursor = '0';
    do {
      const page = await redis.scan(cursor, 'MATCH', keys.authPattern, 'COUNT', 200);
      cursor = page[0];
      if (page[1].length > 0) await redis.del(...page[1]);
    } while (cursor !== '0');
  }

  return {
    getCreds: () => read(keys.authCreds, () => persistence.getCreds(connectionId)),
    async setCreds(value) {
      const enc = encryptSecret(value);
      await persistence.putCreds(orgId, connectionId, enc);
      await cacheOp(() => redis.set(keys.authCreds, enc));
    },
    getKey: (type, id) => read(keys.authKey(type, id), () => persistence.getKey(connectionId, type, id)),
    async setKey(type, id, value) {
      if (value === null) {
        await persistence.deleteKey(connectionId, type, id);
        await cacheOp(() => redis.del(keys.authKey(type, id)));
        return;
      }
      const enc = encryptSecret(value);
      await persistence.putKey(orgId, connectionId, type, id, enc);
      await cacheOp(() => redis.set(keys.authKey(type, id), enc));
    },
    async clear() {
      await persistence.deleteAll(connectionId);
      await cacheOp(sweepCache);
    },
    async resetCache() {
      await sweepCache().catch(() => {
        cacheTrusted = false;
      });
    },
  };
}
