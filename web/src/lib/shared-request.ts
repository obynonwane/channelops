const KEEP_MS = 5000;

const entries = new Map<string, { at: number; answer: Promise<unknown>; running: boolean }>();

/**
 * Runs `load` once for callers that ask the same thing close together, and gives them all the same answer.
 * `keepMs` is how long a finished answer is reused; 0 shares only requests that are still running, so nothing goes stale.
 * A failure is never kept.
 */
export function sharedRequest<T>(key: string, load: () => Promise<T>, keepMs: number = KEEP_MS): Promise<T> {
  const kept = entries.get(key);
  if (kept && (kept.running || Date.now() - kept.at < keepMs)) return kept.answer as Promise<T>;
  const answer = load();
  const entry = { at: Date.now(), answer, running: true };
  entries.set(key, entry);
  const done = () => {
    entry.running = false;
    entry.at = Date.now();
    if (keepMs === 0 && entries.get(key) === entry) entries.delete(key);
  };
  answer.then(done, () => {
    if (entries.get(key) === entry) entries.delete(key);
  });
  return answer;
}

/** Call after anything that changes who the person is or what they may do. */
export function forgetSharedRequests(): void {
  entries.clear();
}
