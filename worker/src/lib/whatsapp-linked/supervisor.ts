import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { createDb, whatsappLinkedSessions } from '../../db/index.js';
import { reconnectDelayMs } from './backoff.js';
import type { LinkedEvent, LinkedWhatsAppEngine, StartOptions } from './engine.js';
import { walKeys } from './keys.js';
import { readLinkedSettings, type LinkedSettings } from './settings.js';

type Db = ReturnType<typeof createDb>;

const LEASE_MS = 60_000;
const QR_SECONDS = 60;
const CODE_SECONDS = 120;
const DAY_SECONDS = 24 * 3600;

const RENEW_IF_OWNER = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;
const RELEASE_IF_OWNER = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

export type SupervisorDeps = {
  db: Db;
  redis: Redis;
  engine: LinkedWhatsAppEngine;
  clearAuth: (connectionId: string) => Promise<void>;
  publish: (event: LinkedEvent) => Promise<void>;
  notify: (orgId: string, subject: string, body: string) => Promise<void>;
  releaseHeld: (connectionId: string) => Promise<unknown>;
  readSettings?: (orgId: string) => Promise<LinkedSettings>;
  now?: () => number;
  random?: () => number;
  schedule?: (fn: () => void, ms: number) => void;
};

type Known = {
  orgId: string;
  attempt: number;
  retryAt: number;
  live: boolean;
  last?: StartOptions | undefined;
  resume?: StartOptions | undefined;
};

/** Keeps each linked number connected: one process holds a number at a time, reconnects with backoff, and reports its state. */
export class LinkedSupervisor {
  private readonly instance = randomUUID();
  private readonly known = new Map<string, Known>();

  constructor(private readonly deps: SupervisorDeps) {
    deps.engine.onEvent(
      (event) => void this.onEvent(event).catch((err) => console.error('[whatsapp-linked] event failed:', err)),
    );
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private settings(orgId: string): Promise<LinkedSettings> {
    return (this.deps.readSettings ?? ((id) => readLinkedSettings(this.deps.db, id)))(orgId);
  }

  private async hold(orgId: string, connectionId: string): Promise<boolean> {
    const { redis } = this.deps;
    const key = walKeys(orgId, connectionId).session;
    if ((await redis.set(key, this.instance, 'PX', LEASE_MS, 'NX')) === 'OK') return true;
    return (await redis.eval(RENEW_IF_OWNER, 1, key, this.instance, String(LEASE_MS))) === 1;
  }

  private async letGo(orgId: string, connectionId: string): Promise<void> {
    await this.deps.redis.eval(RELEASE_IF_OWNER, 1, walKeys(orgId, connectionId).session, this.instance);
  }

  /** Looks at every number that should be running, starts the ones that are not, and stops the ones staff switched off. */
  async reconcile(): Promise<void> {
    const rows = await this.deps.db
      .select({
        connectionId: whatsappLinkedSessions.connectionId,
        orgId: whatsappLinkedSessions.orgId,
        status: whatsappLinkedSessions.status,
      })
      .from(whatsappLinkedSessions)
      .where(inArray(whatsappLinkedSessions.status, ['active', 'linking']));
    for (const row of rows) {
      await this.reconcileOne(row).catch((err) =>
        console.error('[whatsapp-linked] could not reconcile a number:', err),
      );
    }
    const wanted = new Set(rows.map((r) => r.connectionId));
    for (const [connectionId, entry] of this.known) {
      if (!wanted.has(connectionId)) await this.stopOne(connectionId, entry).catch(() => undefined);
    }
  }

  private async reconcileOne(row: { connectionId: string; orgId: string; status: string }): Promise<void> {
    const { connectionId, orgId } = row;
    const entry = this.known.get(connectionId) ?? { orgId, attempt: 0, retryAt: 0, live: false };
    this.known.set(connectionId, entry);
    if (!(await this.settings(orgId)).enabled) return this.stopOne(connectionId, entry);
    if (!(await this.hold(orgId, connectionId))) return this.stopOne(connectionId, entry);
    await this.deps.redis.set(walKeys(orgId, connectionId).heartbeat, String(this.now()), 'EX', 120);
    if (entry.live) await this.publishTargets(orgId, connectionId);
    if (entry.live || this.now() < entry.retryAt) return;
    entry.live = true;
    const options = entry.resume ?? (await this.startOptions(orgId, connectionId, row.status));
    if (!options) {
      entry.live = false;
      return;
    }
    entry.resume = undefined;
    entry.last = options;
    await this.deps.engine.start(options).catch((err) => {
      entry.live = false;
      entry.resume = options;
      console.error('[whatsapp-linked] could not start a number:', err instanceof Error ? err.message : err);
    });
  }

  /** The screen cannot ask the socket, so it leaves a request key; this process lists the groups and keeps the answer for ten minutes, or thirty seconds when the channels could not be read, so a retry asks again soon. */
  private async publishTargets(orgId: string, connectionId: string): Promise<void> {
    const keys = walKeys(orgId, connectionId);
    if (this.deps.engine.state(connectionId) !== 'active') return;
    if ((await this.deps.redis.getdel(keys.targetsRequest)) === null) return;
    const list = await this.deps.engine.listTargets(connectionId);
    await this.deps.redis.set(keys.targets, JSON.stringify(list), 'EX', list.channelsUnavailable ? 30 : 600);
  }

  private async stopOne(connectionId: string, entry: Known): Promise<void> {
    if (!entry.live) return;
    entry.live = false;
    await this.deps.engine.stop(connectionId);
    await this.letGo(entry.orgId, connectionId);
  }

  private async startOptions(orgId: string, connectionId: string, status: string): Promise<StartOptions | null> {
    const key = walKeys(orgId, connectionId).linkRequest;
    const raw = await this.deps.redis.getdel(key);
    if (raw) {
      const asked = JSON.parse(raw) as { method?: string; phoneNumber?: string };
      return {
        connectionId,
        method: asked.method === 'code' ? 'code' : 'qr',
        ...(asked.phoneNumber ? { phoneNumber: asked.phoneNumber } : {}),
      };
    }
    return status === 'active' ? { connectionId, method: 'qr' } : null;
  }

  async onEvent(event: LinkedEvent): Promise<void> {
    const entry = this.known.get(event.connectionId);
    if (!entry) return;
    const keys = walKeys(entry.orgId, event.connectionId);
    if ((event.type === 'message' || event.type === 'receipt') && !(await this.firstSeenLately(keys.prefix))) return;
    if (event.type === 'qr') await this.deps.redis.set(keys.qr, event.qr, 'EX', QR_SECONDS);
    else if (event.type === 'pairing_code') await this.deps.redis.set(keys.code, event.code, 'EX', CODE_SECONDS);
    else if (event.type === 'state') await this.onState(event, entry);
    else if (event.type === 'closed') await this.onClosed(event, entry);
    else await this.deps.publish(event);
  }

  /** One sign of life per number every 5 minutes is enough: a busy number would otherwise write once per message. */
  private async firstSeenLately(prefix: string): Promise<boolean> {
    return (await this.deps.redis.set(`${prefix}:seen`, '1', 'EX', 300, 'NX')) === 'OK';
  }

  private async setStatus(connectionId: string, status: string, more: Record<string, unknown> = {}): Promise<void> {
    await this.deps.db
      .update(whatsappLinkedSessions)
      .set({ status, updatedAt: new Date(this.now()), ...more })
      .where(eq(whatsappLinkedSessions.connectionId, connectionId));
  }

  private async onState(event: Extract<LinkedEvent, { type: 'state' }>, entry: Known): Promise<void> {
    const { connectionId, state } = event;
    if (state === 'active') return this.onActive(connectionId, entry);
    if (state === 'needs_relink' || state === 'logged_out') {
      await this.setStatus(connectionId, state);
      await this.deps.notify(
        entry.orgId,
        'Your linked WhatsApp phone needs to be linked again',
        'The phone linked to ChannelOps was logged out of WhatsApp or replaced. Messages for it will wait until you link it again.',
      );
    }
  }

  private async onActive(connectionId: string, entry: Known): Promise<void> {
    const settings = await this.settings(entry.orgId);
    const [row] = await this.deps.db
      .select({ linkedAt: whatsappLinkedSessions.linkedAt })
      .from(whatsappLinkedSessions)
      .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    const at = new Date(this.now());
    const first = row?.linkedAt
      ? {}
      : { linkedAt: at, warmupUntil: new Date(at.getTime() + settings.warmupDays * 86_400_000) };
    await this.setStatus(connectionId, 'active', { lastSeenAt: at, ...first });
    entry.attempt = 0;
    const keys = walKeys(entry.orgId, connectionId);
    await this.deps.redis.del(keys.qr, keys.code);
    await this.deps.releaseHeld(connectionId);
  }

  private async onClosed(event: Extract<LinkedEvent, { type: 'closed' }>, entry: Known): Promise<void> {
    const { connectionId, reason } = event;
    entry.live = false;
    if (reason === 'logged_out' || reason === 'refused') {
      await this.deps.clearAuth(connectionId);
      return this.letGo(entry.orgId, connectionId);
    }
    if (reason === 'replaced') return this.letGo(entry.orgId, connectionId);
    entry.resume = entry.last;
    const delay = reason === 'restart' ? 0 : reconnectDelayMs(entry.attempt++, this.deps.random);
    entry.retryAt = this.now() + delay;
    (this.deps.schedule ?? ((fn, ms) => void setTimeout(fn, ms).unref()))(() => void this.reconcile(), delay + 50);
  }

  /** Consumes an event the engine published: a message or receipt proves the phone is alive. */
  async onQueuedEvent(event: LinkedEvent): Promise<void> {
    if (event.type !== 'message' && event.type !== 'receipt') return;
    await this.deps.db
      .update(whatsappLinkedSessions)
      .set({ lastSeenAt: new Date(event.at) })
      .where(
        and(eq(whatsappLinkedSessions.connectionId, event.connectionId), eq(whatsappLinkedSessions.status, 'active')),
      );
  }

  /** Once a day at most per number: tells the admins when the phone has not been seen for the staff-set number of days. */
  async remindInactive(): Promise<number> {
    let told = 0;
    const rows = await this.deps.db
      .select({
        connectionId: whatsappLinkedSessions.connectionId,
        orgId: whatsappLinkedSessions.orgId,
        seen: whatsappLinkedSessions.lastSeenAt,
      })
      .from(whatsappLinkedSessions)
      .where(and(eq(whatsappLinkedSessions.status, 'active'), isNotNull(whatsappLinkedSessions.lastSeenAt)));
    for (const row of rows) {
      const settings = await this.settings(row.orgId);
      if (!settings.enabled || !row.seen || this.now() - row.seen.getTime() < settings.inactivityDays * 86_400_000)
        continue;
      const mark = `${walKeys(row.orgId, row.connectionId).prefix}:inactive-told`;
      if ((await this.deps.redis.set(mark, '1', 'EX', DAY_SECONDS, 'NX')) !== 'OK') continue;
      await this.deps.notify(
        row.orgId,
        'Open WhatsApp on your linked phone',
        `The phone linked to ChannelOps has not been seen for ${settings.inactivityDays} days. WhatsApp removes a linked device that stays unused for too long, so open WhatsApp on that phone soon.`,
      );
      told++;
    }
    return told;
  }

  async stopAll(): Promise<void> {
    for (const [connectionId, entry] of this.known) {
      await this.stopOne(connectionId, entry).catch(() => undefined);
    }
  }
}
