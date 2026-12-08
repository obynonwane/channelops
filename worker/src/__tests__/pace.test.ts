import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makePacer } from '../lib/pace.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('makePacer', () => {
  it('lets the first call through at once and spaces the next ones', async () => {
    const wait = makePacer(10);
    const times: number[] = [];
    const calls = [wait(), wait(), wait()].map((p) => p.then(() => times.push(Date.now())));
    await vi.advanceTimersByTimeAsync(500);
    await Promise.all(calls);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(100);
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(100);
  });
});
