import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRefreshWhile } from '../lib/use-refresh-while';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useRefreshWhile', () => {
  it('refreshes on an interval while active, and stops when not', () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderHook(({ active }) => useRefreshWhile(active, refresh, 1000), {
      initialProps: { active: true },
    });
    vi.advanceTimersByTime(3000);
    expect(refresh).toHaveBeenCalledTimes(3);
    rerender({ active: false });
    vi.advanceTimersByTime(3000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('does not start when inactive, and survives a failed refresh', () => {
    const refresh = vi.fn().mockRejectedValue(new Error('offline'));
    renderHook(() => useRefreshWhile(false, refresh, 1000));
    vi.advanceTimersByTime(3000);
    expect(refresh).not.toHaveBeenCalled();
    renderHook(() => useRefreshWhile(true, refresh, 1000));
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  });
});
