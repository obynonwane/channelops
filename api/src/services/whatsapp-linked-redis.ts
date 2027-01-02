import { Redis } from 'ioredis';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The keys of one linked number. The whatsapp-linked process in worker/src/lib/whatsapp-linked/keys.ts writes and reads the same ones (ADR 0043). */
export function walKeys(orgId: string, connectionId: string) {
  if (!UUID.test(orgId) || !UUID.test(connectionId)) throw new Error('orgId and connectionId must be UUIDs');
  const prefix = `wal:${orgId}:${connectionId}`;
  return {
    prefix,
    session: `${prefix}:session`,
    daily: (day: string) => `${prefix}:daily:${day}`,
    circuit: `${prefix}:circuit`,
    qr: `${prefix}:qr`,
    code: `${prefix}:code`,
    linkRequest: `${prefix}:link-request`,
    targets: `${prefix}:targets`,
    targetsRequest: `${prefix}:targets-request`,
    authPattern: `${prefix}:auth:*`,
  };
}

export type LinkedStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number, nx?: 'NX'): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  scan(cursor: string, match: 'MATCH', pattern: string, count: 'COUNT', n: number): Promise<[string, string[]]>;
  exists(key: string): Promise<number>;
  mget(...keys: string[]): Promise<(string | null)[]>;
};

let shared: Redis | null = null;
export function linkedStore(): LinkedStore {
  if (!shared) {
    shared = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      commandTimeout: 2000,
    });
    shared.on('error', () => undefined);
  }
  return shared as unknown as LinkedStore;
}

export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** Removes every cached session key of one number. */
export async function clearAuthCache(store: LinkedStore, orgId: string, connectionId: string): Promise<void> {
  let cursor = '0';
  do {
    const [next, found] = await store.scan(cursor, 'MATCH', walKeys(orgId, connectionId).authPattern, 'COUNT', 200);
    if (found.length) await store.del(...found);
    cursor = next;
  } while (cursor !== '0');
}

/** True for the errors the Redis client gives when it cannot reach the server in time. */
export function isRedisFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'MaxRetriesPerRequestError' ||
    /^(Connection is closed|Command timed out|connect ECONNREFUSED)/i.test(err.message)
  );
}
