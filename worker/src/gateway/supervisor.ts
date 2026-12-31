import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { channels, decryptSecret, platformConnections } from '../db/index.js';
import type { Channel, Db } from '../services/discord-ingest.js';
import { handleDispatch, type BotContext } from './events.js';
import { GatewayClient, type GatewayState, type SocketLike, type StopReason } from './protocol.js';

export const STATE_KEY = (connectionId: string) => `discord-gateway:state:${connectionId}`;
export const STATE_TTL_SECONDS = 120;
const SHARD_START_GAP_MS = 5000;
const RETRY_STOPPED_AFTER_MS = 5 * 60_000;

export type RedisLike = { set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown> };

export type SupervisorDeps = {
  db: Db;
  redis: RedisLike;
  makeSocket: (url: string) => SocketLike;
  fetchGateway: (token: string) => Promise<{ url: string; shards: number } | { failure: 'bad-token' | 'retry' }>;
  now?: () => number;
};

type Group = { key: string; token: string; connectionIds: string[]; guildIds: Set<string> };
type Running = {
  group: Group;
  ctx: BotContext;
  clients: GatewayClient[];
  shardStates: ShardState[];
  since: number;
  startTimers: ReturnType<typeof setTimeout>[];
};
type ShardState = { state: GatewayState; reason?: StopReason | undefined };

/** The bot is known inside the process by a hash, so the token is never a map key or a log line. */
const keyOf = (token: string) => createHash('sha256').update(token).digest('hex').slice(0, 16);

/** One group per distinct bot token, over every active Discord connection that has one. */
export async function loadGroups(db: Db): Promise<Group[]> {
  const rows = await db.query.platformConnections.findMany({
    where: and(eq(platformConnections.platform, 'discord'), eq(platformConnections.status, 'active')),
  });
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const meta = row.meta as Record<string, string> | null;
    if (!meta?.['token'] || meta['mode'] === 'webhook') continue;
    let token: string;
    try {
      token = decryptSecret(meta['token']);
    } catch {
      continue;
    }
    const key = keyOf(token);
    const group = groups.get(key) ?? { key, token, connectionIds: [], guildIds: new Set<string>() };
    group.connectionIds.push(row.id);
    if (meta['guildId']) group.guildIds.add(meta['guildId']);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The state a whole bot shows: live only when every shard is, stopped when any shard cannot go on. */
export function combine(shards: ShardState[]): ShardState {
  const stopped = shards.find((s) => s.state === 'stopped');
  if (stopped) return stopped;
  if (shards.length > 0 && shards.every((s) => s.state === 'live')) return { state: 'live' };
  return { state: shards.some((s) => s.state === 'reconnecting') ? 'reconnecting' : 'connecting' };
}

export class Supervisor {
  private readonly running = new Map<string, Running>();
  private readonly now: () => number;
  private busy = false;

  constructor(private readonly deps: SupervisorDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** One pass at a time: a slow Discord answer must not let the next tick open the same bot twice. */
  async reconcile(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.reconcileOnce();
    } finally {
      this.busy = false;
    }
  }

  private async reconcileOnce(): Promise<void> {
    const groups = await loadGroups(this.deps.db);
    const wanted = new Set(groups.map((g) => g.key));
    for (const [key, run] of this.running) {
      if (!wanted.has(key) || this.shouldRetry(run)) this.close(key, run);
    }
    const monitored = await this.deps.db.query.channels.findMany({
      where: and(eq(channels.platform, 'discord'), eq(channels.monitor, true)),
    });
    for (const group of groups) {
      const run = this.running.get(group.key);
      if (run) this.refresh(run, group, monitored);
      else await this.open(group, monitored);
    }
  }

  /** A bot stopped for a cause the customer can fix (a switch in the Discord portal) is tried again after a while. */
  private shouldRetry(run: Running): boolean {
    return combine(run.shardStates).state === 'stopped' && this.now() - run.since >= RETRY_STOPPED_AFTER_MS;
  }

  private close(key: string, run: Running): void {
    run.startTimers.forEach(clearTimeout);
    run.clients.forEach((c) => c.stop());
    this.running.delete(key);
  }

  stopAll(): void {
    for (const [key, run] of [...this.running]) this.close(key, run);
  }

  /** Writes the state of every connection, so the api can read it; the keys expire if this process dies. */
  async publish(): Promise<void> {
    for (const run of this.running.values()) {
      const shown = combine(run.shardStates);
      const value = JSON.stringify({ state: shown.state, reason: shown.reason, since: run.since });
      for (const id of run.group.connectionIds) {
        await this.deps.redis.set(STATE_KEY(id), value, 'EX', STATE_TTL_SECONDS).catch(() => undefined);
      }
    }
  }

  private refresh(run: Running, group: Group, monitored: Channel[]): void {
    run.group = group;
    run.ctx.guildIds = group.guildIds;
    run.ctx.channels = channelMap(group, monitored);
  }

  private async open(group: Group, monitored: Channel[]): Promise<void> {
    const found = await this.deps.fetchGateway(group.token);
    if ('failure' in found) {
      if (found.failure === 'bad-token') this.recordStopped(group, 'bad-token');
      return;
    }
    const ctx: BotContext = {
      db: this.deps.db,
      botToken: group.token,
      channels: channelMap(group, monitored),
      guildIds: group.guildIds,
      botUserId: null,
      parents: new Map(),
    };
    const run: Running = { group, ctx, clients: [], shardStates: [], since: this.now(), startTimers: [] };
    this.running.set(group.key, run);
    for (let shard = 0; shard < found.shards; shard++) {
      run.shardStates.push({ state: 'connecting' });
      run.clients.push(this.client(run, found.url, [shard, found.shards]));
    }
    run.clients.forEach((client, i) => run.startTimers.push(setTimeout(() => client.start(), i * SHARD_START_GAP_MS)));
  }

  private client(run: Running, url: string, shard: [number, number]): GatewayClient {
    return new GatewayClient({
      token: run.group.token,
      url,
      shard,
      makeSocket: this.deps.makeSocket,
      onDispatch: (event, data) => void handleDispatch(run.ctx, event, data),
      onState: (state, reason) => {
        const before = combine(run.shardStates);
        run.shardStates[shard[0]] = { state, reason };
        const after = combine(run.shardStates);
        if (after.state !== before.state) run.since = this.now();
        console.log(
          `[discord-gateway] bot ${run.group.key} shard ${shard[0]}: ${state}${reason ? ` (${reason})` : ''}`,
        );
        void this.publish();
      },
    });
  }

  private recordStopped(group: Group, reason: StopReason): void {
    const value = JSON.stringify({ state: 'stopped', reason, since: this.now() });
    for (const id of group.connectionIds) {
      void this.deps.redis.set(STATE_KEY(id), value, 'EX', STATE_TTL_SECONDS).catch(() => undefined);
    }
  }
}

function channelMap(group: Group, monitored: Channel[]): Map<string, Channel[]> {
  const mine = new Set(group.connectionIds);
  const byId = new Map<string, Channel[]>();
  for (const c of monitored) {
    if (mine.has(c.platformConnectionId)) byId.set(c.externalId, [...(byId.get(c.externalId) ?? []), c]);
  }
  return byId;
}
