/** Entry point of the `discord-gateway` container: keeps one live Discord connection per bot. Idle unless switched on. */
import { Redis } from 'ioredis';
import { createDb } from './db/index.js';
import { Supervisor, type SupervisorDeps } from './gateway/supervisor.js';
import type { SocketLike } from './gateway/protocol.js';

const RECONCILE_EVERY_MS = 60_000;
const PUBLISH_EVERY_MS = 30_000;

async function fetchGateway(token: string): ReturnType<SupervisorDeps['fetchGateway']> {
  try {
    const res = await fetch('https://discord.com/api/v10/gateway/bot', {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) return { failure: 'bad-token' };
    if (!res.ok) return { failure: 'retry' };
    const data = (await res.json()) as { url?: string; shards?: number };
    if (!data.url) return { failure: 'retry' };
    return { url: data.url, shards: Math.max(1, data.shards ?? 1) };
  } catch {
    return { failure: 'retry' };
  }
}

function main(): void {
  if (process.env['DISCORD_GATEWAY_ENABLED'] !== 'true') {
    console.log('[discord-gateway] DISCORD_GATEWAY_ENABLED is not true; idle.');
    setInterval(() => undefined, 1 << 30);
    process.on('SIGTERM', () => process.exit(0));
    process.on('SIGINT', () => process.exit(0));
    return;
  }
  if (!process.env['DATABASE_URL']) {
    console.error('[discord-gateway] DATABASE_URL is not set; cannot start.');
    process.exit(1);
  }
  const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
  const supervisor = new Supervisor({
    db: createDb(process.env['DATABASE_URL']!),
    redis,
    makeSocket: (url) => new WebSocket(url) as unknown as SocketLike,
    fetchGateway,
  });
  const reconcile = () =>
    supervisor
      .reconcile()
      .catch((err) => console.error('[discord-gateway] reconcile failed:', err instanceof Error ? err.message : err));
  void reconcile();
  const timers = [
    setInterval(reconcile, RECONCILE_EVERY_MS),
    setInterval(() => void supervisor.publish(), PUBLISH_EVERY_MS),
  ];
  const shutdown = () => {
    timers.forEach(clearInterval);
    supervisor.stopAll();
    void redis.quit().finally(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  console.log('[discord-gateway] started');
}

main();
