import { describe, it, expect, vi } from 'vitest';
import { createOutageGuard } from '../lib/outage-guard';

describe('createOutageGuard', () => {
  it('returns the result of a call that works', async () => {
    const guard = createOutageGuard(30_000, () => 0);
    expect(await guard(async () => 'api name', 'fallback')).toBe('api name');
  });

  it('returns the fallback when the call fails', async () => {
    const guard = createOutageGuard(30_000, () => 0);
    expect(
      await guard(async () => {
        throw new Error('down');
      }, 'fallback'),
    ).toBe('fallback');
  });

  it('skips the call during the cooldown after a failure', async () => {
    let t = 0;
    const guard = createOutageGuard(30_000, () => t);
    await guard(async () => {
      throw new Error('down');
    }, 'fallback');
    const call = vi.fn(async () => 'api name');
    t = 10_000;
    expect(await guard(call, 'fallback')).toBe('fallback');
    expect(call).not.toHaveBeenCalled();
  });

  it('tries again once the cooldown has passed, and recovers', async () => {
    let t = 0;
    const guard = createOutageGuard(30_000, () => t);
    await guard(async () => {
      throw new Error('down');
    }, 'fallback');
    t = 30_001;
    expect(await guard(async () => 'api name', 'fallback')).toBe('api name');
    t = 30_002;
    expect(await guard(async () => 'again', 'fallback')).toBe('again');
  });

  it('starts a new cooldown when the retry fails too', async () => {
    let t = 0;
    const guard = createOutageGuard(30_000, () => t);
    await guard(async () => {
      throw new Error('down');
    }, 'fallback');
    t = 31_000;
    await guard(async () => {
      throw new Error('still down');
    }, 'fallback');
    const call = vi.fn(async () => 'api name');
    t = 40_000;
    expect(await guard(call, 'fallback')).toBe('fallback');
    expect(call).not.toHaveBeenCalled();
  });
});
