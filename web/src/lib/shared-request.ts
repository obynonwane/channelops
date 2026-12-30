const running = new Map<string, Promise<unknown>>();

/** Callers that ask the same thing while it is still being fetched get the one answer. A finished answer is never reused. */
export function sharedRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const joined = running.get(key);
  if (joined) return joined as Promise<T>;
  const answer = load();
  running.set(key, answer);
  const done = () => {
    if (running.get(key) === answer) running.delete(key);
  };
  answer.then(done, done);
  return answer;
}

/** Called when anything changes: a read that starts after this never joins one that started before it. */
export function forgetSharedRequests(): void {
  running.clear();
}
