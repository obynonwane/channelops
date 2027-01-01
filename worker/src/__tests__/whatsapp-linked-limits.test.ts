import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { walKeys } from '../lib/whatsapp-linked/keys.js';
import {
  between,
  checkTurn,
  dailyCapFor,
  isBreakerOpen,
  quietWaitMs,
  recordError,
  recordSend,
  recordSuccess,
  releaseSendLock,
  takeSendLock,
} from '../lib/whatsapp-linked/limits.js';
import { resolveSettings } from '../lib/whatsapp-linked/settings.js';

const url = process.env['REDIS_URL'];
const ORG = '11111111-1111-4111-8111-111111111111';
const CONN = '22222222-2222-4222-8222-222222222222';
const settings = resolveSettings([], ORG, true);
const noon = Date.UTC(2027, 0, 5, 12, 0, 0);

describe('quiet hours', () => {
  it('waits until the end of the quiet window in the organisation time zone', () => {
    const lagos = { ...settings, timeZone: 'Africa/Lagos' };
    const twoAmLagos = Date.UTC(2027, 0, 5, 1, 0, 0);
    expect(quietWaitMs(lagos, twoAmLagos)).toBe(4 * 3600 * 1000);
    expect(quietWaitMs(lagos, Date.UTC(2027, 0, 5, 12, 0, 0))).toBe(0);
  });

  it('handles a window that crosses midnight, and none when start equals end', () => {
    const night = { ...settings, quietStart: '22:00', quietEnd: '06:00' };
    expect(quietWaitMs(night, Date.UTC(2027, 0, 5, 23, 0, 0))).toBe(7 * 3600 * 1000);
    expect(quietWaitMs(night, Date.UTC(2027, 0, 5, 3, 0, 0))).toBe(3 * 3600 * 1000);
    expect(quietWaitMs({ ...settings, quietStart: '08:00', quietEnd: '08:00' }, Date.UTC(2027, 0, 5, 8, 0, 0))).toBe(0);
  });
});

describe('the daily cap', () => {
  it('uses the warm-up cap until the warm-up ends', () => {
    expect(dailyCapFor(settings, new Date(noon + 1000), noon)).toBe(20);
    expect(dailyCapFor(settings, new Date(noon - 1000), noon)).toBe(50);
    expect(dailyCapFor(settings, null, noon)).toBe(50);
  });
});

describe('between', () => {
  it('stays inside its range', () => {
    expect(between(3, 10, () => 0)).toBe(3);
    expect(between(3, 10, () => 0.999999)).toBe(10);
  });
});

describe.skipIf(!url)('limits against a real Redis', () => {
  const redis = new Redis(url ?? 'redis://localhost:6379');
  const keys = walKeys(ORG, CONN);
  const ctx = { now: noon, warmupUntil: null, urgent: false };

  beforeEach(async () => {
    const found = await redis.keys(`${keys.prefix}:*`);
    if (found.length) await redis.del(...found);
  });
  afterAll(async () => {
    await redis.quit();
  });

  it('lets only one of two workers send at a time, and only the owner releases', async () => {
    const [a, b] = await Promise.all([takeSendLock(redis, keys), takeSendLock(redis, keys)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    await releaseSendLock(redis, keys, 'someone-else');
    expect(await takeSendLock(redis, keys)).toBeNull();
    await releaseSendLock(redis, keys, (a ?? b)!);
    expect(await takeSendLock(redis, keys)).not.toBeNull();
  });

  it('rests the number after a burst, for a random 2 to 5 minutes', async () => {
    for (let i = 0; i < 14; i++) await recordSend(redis, keys, settings, noon + i, () => 0);
    expect((await checkTurn(redis, keys, settings, ctx)).ok).toBe(true);
    await recordSend(redis, keys, settings, noon + 14, () => 0);
    const turn = await checkTurn(redis, keys, settings, ctx);
    expect(turn.ok).toBe(false);
    if (!turn.ok) {
      expect(turn.retryAfterMs).toBeGreaterThan(100_000);
      expect(turn.retryAfterMs).toBeLessThanOrEqual(120_000);
      expect(turn.reason).toMatch(/resting/i);
    }
    await redis.del(`${keys.batch}:cooldown`);
    expect((await checkTurn(redis, keys, settings, ctx)).ok).toBe(true);
  });

  it('stops at the daily cap and waits for the next day', async () => {
    const small = { ...settings, defaultDailyCap: 3, burstSize: 100 };
    for (let i = 0; i < 3; i++) await recordSend(redis, keys, small, noon + i);
    const turn = await checkTurn(redis, keys, small, ctx);
    expect(turn.ok).toBe(false);
    if (!turn.ok) {
      expect(turn.retryAfterMs).toBe(12 * 3600 * 1000 - 0);
      expect(turn.reason).toContain('3 messages today');
    }
  });

  it('counts the day in the organisation time zone', async () => {
    const auckland = { ...settings, defaultDailyCap: 1, burstSize: 100, timeZone: 'Pacific/Auckland' };
    const tenLocal = Date.UTC(2027, 0, 4, 21, 0, 0);
    await recordSend(redis, keys, auckland, tenLocal);
    const turn = await checkTurn(redis, keys, auckland, { ...ctx, now: tenLocal });
    expect(turn.ok).toBe(false);
    if (!turn.ok) expect(turn.retryAfterMs).toBe(14 * 3600 * 1000);
    expect(
      (await checkTurn(redis, keys, auckland, { ...ctx, urgent: true, now: tenLocal + 14 * 3600 * 1000 })).ok,
    ).toBe(true);
  });

  it('counts the warm-up cap during the first days', async () => {
    const warm = { ...ctx, warmupUntil: new Date(noon + 86_400_000) };
    const big = { ...settings, burstSize: 100 };
    for (let i = 0; i < 20; i++) await recordSend(redis, keys, big, noon + i);
    expect((await checkTurn(redis, keys, big, warm)).ok).toBe(false);
    expect((await checkTurn(redis, keys, big, ctx)).ok).toBe(true);
  });

  it('lets an urgent message through quiet hours but not through the cap', async () => {
    const quiet = { ...ctx, now: Date.UTC(2027, 0, 5, 2, 0, 0) };
    expect((await checkTurn(redis, keys, settings, quiet)).ok).toBe(false);
    expect((await checkTurn(redis, keys, settings, { ...quiet, urgent: true })).ok).toBe(true);
  });

  it('opens the breaker after three errors, then allows one test send and closes on success', async () => {
    expect(await recordError(redis, keys, settings, noon)).toBe(false);
    expect(await recordError(redis, keys, settings, noon + 1)).toBe(false);
    expect(await recordError(redis, keys, settings, noon + 2)).toBe(true);
    expect(await isBreakerOpen(redis, keys)).toBe(true);
    expect((await checkTurn(redis, keys, settings, ctx)).ok).toBe(false);

    await redis.del(keys.circuit);
    expect(await isBreakerOpen(redis, keys)).toBe(false);
    expect((await checkTurn(redis, keys, settings, ctx)).ok).toBe(true);

    expect(await recordError(redis, keys, settings, noon + 3)).toBe(true);
    expect(await isBreakerOpen(redis, keys)).toBe(true);

    await redis.del(keys.circuit);
    await recordSuccess(redis, keys);
    expect(await recordError(redis, keys, settings, noon + 4)).toBe(false);
  });

  it('forgets old errors once the window has passed', async () => {
    await recordError(redis, keys, settings, noon);
    await recordError(redis, keys, settings, noon + 1);
    expect(await recordError(redis, keys, settings, noon + 11 * 60_000)).toBe(false);
  });

  it('keeps one number apart from another', async () => {
    const other = walKeys(ORG, '33333333-3333-4333-8333-333333333333');
    await takeSendLock(redis, keys);
    expect(await takeSendLock(redis, other)).not.toBeNull();
    await redis.del(other.sendLock);
  });
});
