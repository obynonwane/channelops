/** Entry point of the `whatsapp-linked` container: keeps each linked phone connected and sends its queued messages. Idle unless switched on. */
import { Queue, Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { createDb, platformConnections } from './db/index.js';
import { createAuthStore, createPgPersistence } from './lib/whatsapp-linked/auth-state.js';
import { BaileysEngine } from './lib/whatsapp-linked/baileys-engine.js';
import { requeueLinkedSend } from './lib/whatsapp-linked/handoff.js';
import { WAL_EVENTS_QUEUE, WAL_SEND_QUEUE } from './lib/whatsapp-linked/keys.js';
import { proxyAgentFor } from './lib/whatsapp-linked/proxy.js';
import { LinkedSupervisor } from './lib/whatsapp-linked/supervisor.js';
import { notifyOrgAdmins } from './lib/notify-org.js';
import type { LinkedEvent } from './lib/whatsapp-linked/engine.js';
import type { LinkedSendJob } from './lib/whatsapp-linked/job.js';
import { processLinkedSend } from './processors/whatsapp-linked-send.js';
import { releaseHeldForConnection } from './processors/whatsapp-linked-release.js';

const RECONCILE_EVERY_MS = 15_000;
const REMIND_EVERY_MS = 6 * 3600_000;

function idle(): void {
  console.log('[whatsapp-linked] WHATSAPP_LINKED_ENABLED is not true; idle.');
  setInterval(() => undefined, 1 << 30);
  process.on('SIGTERM', () => process.exit(0));
  process.on('SIGINT', () => process.exit(0));
}

function main(): void {
  if (process.env['WHATSAPP_LINKED_ENABLED'] !== 'true') return idle();
  if (!process.env['DATABASE_URL'] || !process.env['BETTER_AUTH_SECRET']) {
    console.error('[whatsapp-linked] DATABASE_URL and BETTER_AUTH_SECRET must be set; cannot start.');
    process.exit(1);
  }
  const url = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  const db = createDb(process.env['DATABASE_URL']);
  const redis = new Redis(url);
  const connection = { url };
  const persistence = createPgPersistence(db);
  const authFor = async (connectionId: string) => {
    const [conn] = await db
      .select({ orgId: platformConnections.orgId })
      .from(platformConnections)
      .where(eq(platformConnections.id, connectionId));
    if (!conn) throw new Error('connection not found');
    return createAuthStore({ orgId: conn.orgId, connectionId, redis, persistence });
  };
  const engine = new BaileysEngine({ authFor, agentFor: (id) => proxyAgentFor(db, id) });
  const events = new Queue<LinkedEvent>(WAL_EVENTS_QUEUE, { connection });
  const supervisor = new LinkedSupervisor({
    db,
    redis,
    engine,
    clearAuth: async (id) => (await authFor(id)).clear(),
    publish: async (event) => void (await events.add('event', event, { removeOnComplete: true, removeOnFail: 100 })),
    notify: (orgId, subject, body) => notifyOrgAdmins(orgId, subject, body, undefined, { mandatory: true }),
    releaseHeld: (id) => releaseHeldForConnection(db, id),
  });
  const sendWorker = new Worker<LinkedSendJob>(
    WAL_SEND_QUEUE,
    (job) => processLinkedSend(job.data, { db, redis, engine, requeue: requeueLinkedSend }),
    { connection, concurrency: 5 },
  );
  const eventsWorker = new Worker<LinkedEvent>(WAL_EVENTS_QUEUE, (job) => supervisor.onQueuedEvent(job.data), {
    connection,
    concurrency: 1,
  });
  for (const w of [sendWorker, eventsWorker])
    w.on('failed', (job, err) => console.error(`[whatsapp-linked] job ${job?.id} failed:`, err.message));
  const log = (what: string) => (err: unknown) =>
    console.error(`[whatsapp-linked] ${what} failed:`, err instanceof Error ? err.message : err);
  void supervisor.reconcile().catch(log('reconcile'));
  const timers = [
    setInterval(() => void supervisor.reconcile().catch(log('reconcile')), RECONCILE_EVERY_MS),
    setInterval(() => void supervisor.remindInactive().catch(log('reminder')), REMIND_EVERY_MS),
  ];
  const shutdown = () => {
    timers.forEach(clearInterval);
    void Promise.all([sendWorker.close(), eventsWorker.close(), supervisor.stopAll()])
      .then(() => Promise.all([events.close(), redis.quit()]))
      .finally(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
