import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { LinkedSettings } from './settings.js';
import { walKeys } from './keys.js';

type Keys = ReturnType<typeof walKeys>;

const LOCK_MS = 30_000;
const DAY_MS = 24 * 3600 * 1000;

export type Turn = { ok: true } | { ok: false; retryAfterMs: number; reason: string };

export type TurnContext = {
  now: number;
  warmupUntil: Date | null;
  urgent: boolean;
};

const RELEASE_IF_OWNER = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

export const between = (min: number, max: number, random: () => number = Math.random): number =>
  Math.floor(min + random() * (max - min + 1));

/** One send at a time per number: the lock is held by a token and only its owner can release it. */
export async function takeSendLock(redis: Redis, keys: Keys, ttlMs: number = LOCK_MS): Promise<string | null> {
  const token = randomUUID();
  const got = await redis.set(keys.sendLock, token, 'PX', Math.max(ttlMs, LOCK_MS), 'NX');
  return got === 'OK' ? token : null;
}

const EXTEND_IF_OWNER = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;

/** Keeps the lock while a long send goes on. Does nothing when the lock has already passed to another send. */
export async function extendSendLock(redis: Redis, keys: Keys, token: string, ttlMs: number): Promise<void> {
  await redis.eval(EXTEND_IF_OWNER, 1, keys.sendLock, token, String(ttlMs));
}

export async function releaseSendLock(redis: Redis, keys: Keys, token: string): Promise<void> {
  await redis.eval(RELEASE_IF_OWNER, 1, keys.sendLock, token);
}

const dayOf = (now: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(now),
  );

function minutesOfDay(now: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(now))
    .reduce<Record<string, string>>((all, p) => ({ ...all, [p.type]: p.value }), {});
  return Number(parts['hour']) * 60 + Number(parts['minute']);
}

const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Milliseconds until the quiet hours end, or 0 when it is not quiet now. */
export function quietWaitMs(
  settings: Pick<LinkedSettings, 'quietStart' | 'quietEnd' | 'timeZone'>,
  now: number,
): number {
  const start = toMinutes(settings.quietStart);
  const end = toMinutes(settings.quietEnd);
  if (start === end) return 0;
  const current = minutesOfDay(now, settings.timeZone);
  const quiet = start < end ? current >= start && current < end : current >= start || current < end;
  if (!quiet) return 0;
  const minutes = (end - current + 1440) % 1440;
  return Math.max(minutes, 1) * 60_000;
}

export function dailyCapFor(settings: LinkedSettings, warmupUntil: Date | null, now: number): number {
  return warmupUntil && warmupUntil.getTime() > now ? settings.warmupDailyCap : settings.defaultDailyCap;
}

async function breakerWait(redis: Redis, keys: Keys): Promise<number> {
  const left = await redis.pttl(keys.circuit);
  return left > 0 ? left : 0;
}

async function burstWait(redis: Redis, keys: Keys): Promise<number> {
  const left = await redis.pttl(`${keys.batch}:cooldown`);
  return left > 0 ? left : 0;
}

async function dailyWait(
  redis: Redis,
  keys: Keys,
  cap: number,
  at: { now: number; timeZone: string },
): Promise<number> {
  const sent = Number((await redis.get(keys.daily(dayOf(at.now, at.timeZone)))) ?? 0);
  if (sent < cap) return 0;
  return (1440 - minutesOfDay(at.now, at.timeZone)) * 60_000;
}

/** Whether the next message may go now, and if not how long to wait and why, in words the operator can read. */
export async function checkTurn(redis: Redis, keys: Keys, settings: LinkedSettings, ctx: TurnContext): Promise<Turn> {
  const open = await breakerWait(redis, keys);
  if (open > 0)
    return { ok: false, retryAfterMs: open, reason: 'Sending from this number is paused after repeated errors.' };
  if (!ctx.urgent) {
    const quiet = quietWaitMs(settings, ctx.now);
    if (quiet > 0) return { ok: false, retryAfterMs: quiet, reason: 'Waiting for quiet hours to end.' };
  }
  const cooldown = await burstWait(redis, keys);
  if (cooldown > 0)
    return { ok: false, retryAfterMs: cooldown, reason: 'Resting this number briefly between batches.' };
  const cap = dailyCapFor(settings, ctx.warmupUntil, ctx.now);
  const wait = await dailyWait(redis, keys, cap, { now: ctx.now, timeZone: settings.timeZone });
  if (wait > 0)
    return { ok: false, retryAfterMs: wait, reason: `This number reached its limit of ${cap} messages today.` };
  return { ok: true };
}

/** Counts a message that went out: the daily total, and the rolling batch that triggers a rest after a burst. */
export async function recordSend(
  redis: Redis,
  keys: Keys,
  settings: LinkedSettings,
  now: number,
  random: () => number = Math.random,
): Promise<void> {
  const day = keys.daily(dayOf(now, settings.timeZone));
  await redis
    .multi()
    .incr(day)
    .pexpire(day, 2 * DAY_MS)
    .exec();
  const windowMs = settings.burstWindowMinutes * 60_000;
  await redis.zremrangebyscore(keys.batch, 0, now - windowMs);
  await redis.zadd(keys.batch, now, `${now}:${randomUUID()}`);
  await redis.pexpire(keys.batch, windowMs);
  if ((await redis.zcard(keys.batch)) < settings.burstSize) return;
  await redis.del(keys.batch);
  await redis.set(
    `${keys.batch}:cooldown`,
    '1',
    'PX',
    between(settings.cooldownMinSeconds, settings.cooldownMaxSeconds, random) * 1000,
  );
}

/** A send went through: a number that was being tried again after a pause is trusted again. */
export async function recordSuccess(redis: Redis, keys: Keys): Promise<void> {
  await redis.del(`${keys.circuit}:half`, keys.errors);
}

/** Counts a failed send and opens the breaker after too many. Returns true when this error opened it. */
export async function recordError(redis: Redis, keys: Keys, settings: LinkedSettings, now: number): Promise<boolean> {
  const halfOpen = (await redis.exists(`${keys.circuit}:half`)) === 1;
  const windowMs = settings.breakerWindowMinutes * 60_000;
  await redis.zremrangebyscore(keys.errors, 0, now - windowMs);
  await redis.zadd(keys.errors, now, `${now}:${randomUUID()}`);
  await redis.pexpire(keys.errors, windowMs);
  const errors = await redis.zcard(keys.errors);
  if (!halfOpen && errors < settings.breakerErrors) return false;
  await redis.set(keys.circuit, '1', 'PX', settings.breakerOpenMinutes * 60_000);
  await redis.set(`${keys.circuit}:half`, '1');
  await redis.del(keys.errors);
  return true;
}

export async function isBreakerOpen(redis: Redis, keys: Keys): Promise<boolean> {
  return (await breakerWait(redis, keys)) > 0;
}
