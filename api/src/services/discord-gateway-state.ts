import { Redis } from 'ioredis';

/** What an operator is told about a Discord connection's live feed. Absent when the Gateway is switched off. */
export type GatewayShown = 'live' | 'down' | 'needs-intent';

const DOWN_AFTER_MS = 10 * 60_000;
const MISSING_KEY_TTL_SECONDS = 86_400;

type StateRecord = { state?: string; reason?: string; since?: number };

export type StateStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
};

// The key and the record shape (`state`, `reason`, `since`) are written by worker/src/gateway/supervisor.ts; ADR 0042.

const stateKey = (id: string) => `discord-gateway:state:${id}`;
const missingKey = (id: string) => `discord-gateway:missing:${id}`;

export function gatewayEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DISCORD_GATEWAY_ENABLED'] === 'true';
}

/** A feed that is not live is shown as down only once it has been that way for 10 minutes; a missing Message Content switch at once. */
export function judge(record: StateRecord | null, missingSince: number | null, now: number): GatewayShown | undefined {
  if (record?.state === 'live') return 'live';
  if (record?.state === 'stopped' && record.reason === 'needs-intent') return 'needs-intent';
  const since = record ? (record.since ?? now) : missingSince;
  return since !== null && now - since >= DOWN_AFTER_MS ? 'down' : undefined;
}

let shared: Redis | null = null;
function redis(): StateStore {
  if (!shared) {
    shared = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      commandTimeout: 1000,
    });
    shared.on('error', () => undefined);
  }
  return shared as unknown as StateStore;
}

/** For a missing record the api itself notes when it first noticed, so "down for 10 minutes" can be judged. */
async function missingSinceFor(store: StateStore, id: string, now: number): Promise<number> {
  await store.set(missingKey(id), String(now), 'EX', MISSING_KEY_TTL_SECONDS, 'NX');
  await store.expire(missingKey(id), MISSING_KEY_TTL_SECONDS);
  const noted = Number(await store.get(missingKey(id)));
  return Number.isFinite(noted) && noted > 0 ? noted : now;
}

async function stateOf(store: StateStore, id: string, now: number): Promise<GatewayShown | undefined> {
  const raw = await store.get(stateKey(id));
  const record = raw ? (JSON.parse(raw) as StateRecord) : null;
  if (record) {
    await store.del(missingKey(id));
    return judge(record, null, now);
  }
  return judge(null, await missingSinceFor(store, id, now), now);
}

/** The live-feed note for each connection id. A Redis problem on one id gives no note for it rather than a wrong one. */
export async function gatewayStates(
  ids: string[],
  now = Date.now(),
  store?: StateStore,
): Promise<Map<string, GatewayShown>> {
  const shown = new Map<string, GatewayShown>();
  if (!gatewayEnabled() || ids.length === 0) return shown;
  const s = store ?? redis();
  const answers = await Promise.all(ids.map((id) => stateOf(s, id, now).catch(() => undefined)));
  ids.forEach((id, i) => {
    const state = answers[i];
    if (state) shown.set(id, state);
  });
  return shown;
}
