/**
 * After a call fails, answer with the fallback straight away for `cooldownMs` instead of waiting for
 * the same timeout on every request. A short api outage then costs one slow request, not all of them.
 */
export function createOutageGuard(cooldownMs = 30_000, now: () => number = Date.now) {
  let failedAt: number | null = null;

  return async function guard<T>(call: () => Promise<T>, fallback: T): Promise<T> {
    if (failedAt !== null && now() - failedAt < cooldownMs) return fallback;
    try {
      const result = await call();
      failedAt = null;
      return result;
    } catch {
      failedAt = now();
      return fallback;
    }
  };
}
