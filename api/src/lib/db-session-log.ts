/**
 * Logs one line about the database sessions when readiness fails. One look at a time and at most one in the interval, so a
 * loop of failing probes cannot open a stream of extra connections to a database that is already struggling.
 */
export function createSessionLogger(
  describe: (() => Promise<string>) | undefined,
  { minIntervalMs = 30_000, now = Date.now }: { minIntervalMs?: number; now?: () => number } = {},
): (ready: boolean) => Promise<void> {
  let inFlight = false;
  let lastAt = -Infinity;
  return async (ready) => {
    if (ready || !describe || inFlight || now() - lastAt < minIntervalMs) return;
    inFlight = true;
    lastAt = now();
    try {
      console.error(`[ready] ${await describe()}`);
    } catch {
      console.error('[ready] could not read database sessions');
    } finally {
      inFlight = false;
    }
  };
}
