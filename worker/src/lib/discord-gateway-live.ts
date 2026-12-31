import { Redis } from 'ioredis';

const SAFETY_NET_MS = 300_000;
const MIN_SAFETY_NET_MS = 30_000;

export const gatewayStateKey = (connectionId: string) => `discord-gateway:state:${connectionId}`;

export function gatewayEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DISCORD_GATEWAY_ENABLED'] === 'true';
}

/** How often a connection whose live feed is up is still polled, as a safety net. */
export function safetyNetMs(env: NodeJS.ProcessEnv = process.env): number {
  const asked = Number(env['DISCORD_POLL_EVERY_MS']);
  return Number.isFinite(asked) && asked >= MIN_SAFETY_NET_MS ? asked : SAFETY_NET_MS;
}

type Getter = { get(key: string): Promise<string | null> };

let shared: Redis | null = null;
function redis(): Getter {
  shared ??= new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379', {
    lazyConnect: false,
    maxRetriesPerRequest: 1,
  });
  return shared;
}

/** Connections whose live feed reported `live` recently. A Redis problem means none: everything is then polled. */
export async function liveConnections(ids: string[], store: Getter = redis()): Promise<Set<string>> {
  const live = new Set<string>();
  for (const id of ids) {
    try {
      const raw = await store.get(gatewayStateKey(id));
      if (raw && (JSON.parse(raw) as { state?: string }).state === 'live') live.add(id);
    } catch {
      // A missing or unreadable answer counts as not live.
    }
  }
  return live;
}

/** Last time each connection was polled while its live feed was up. */
const lastPolled = new Map<string, number>();

/** The connection ids to poll now: all of them without the live feed; with it, the live ones only once per safety-net interval. */
export async function connectionsToPoll(ids: string[], now: number, store?: Getter): Promise<Set<string>> {
  if (!gatewayEnabled()) return new Set(ids);
  const live = await liveConnections(ids, store);
  const due = new Set<string>();
  for (const id of ids) {
    if (!live.has(id) || now - (lastPolled.get(id) ?? 0) >= safetyNetMs()) {
      due.add(id);
      if (live.has(id)) lastPolled.set(id, now);
    }
  }
  return due;
}

export function forgetPolledForTests(): void {
  lastPolled.clear();
}
