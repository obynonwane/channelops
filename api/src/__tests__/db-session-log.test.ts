import { describe, it, expect, vi, afterEach } from 'vitest';
import { createSessionLogger } from '../lib/db-session-log.js';

afterEach(() => vi.restoreAllMocks());

describe('createSessionLogger', () => {
  it('does nothing when ready or when there is nothing to call', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const describe = vi.fn(async () => 'line');
    await createSessionLogger(describe)(true);
    await createSessionLogger(undefined)(false);
    expect(describe).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('logs at most once in the interval, then again after it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let t = 1_000_000;
    const describe = vi.fn(async () => 'line');
    const logOnce = createSessionLogger(describe, { minIntervalMs: 30_000, now: () => t });
    await logOnce(false);
    t += 29_000;
    await logOnce(false);
    expect(describe).toHaveBeenCalledTimes(1);
    t += 2_000;
    await logOnce(false);
    expect(describe).toHaveBeenCalledTimes(2);
  });

  it('runs one look at a time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let release: (s: string) => void = () => {};
    const describe = vi.fn(() => new Promise<string>((r) => (release = r)));
    const logOnce = createSessionLogger(describe, { minIntervalMs: 0 });
    const first = logOnce(false);
    await logOnce(false);
    expect(describe).toHaveBeenCalledTimes(1);
    release('line');
    await first;
    await logOnce(false);
    expect(describe).toHaveBeenCalledTimes(2);
  });
});
