/** How long to wait before opening a dropped connection again: doubles each time up to a minute, with jitter so many numbers do not return together. */
export function reconnectDelayMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(60_000, 1000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.75 + random() * 0.5));
}
