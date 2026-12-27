import { describe, it, expect } from 'vitest';
import { summarizeSessions } from '../lib/db-session-summary.js';

describe('summarizeSessions', () => {
  it('counts sessions by state, names the longest running one and the pool size', () => {
    const line = summarizeSessions(
      [
        { state: 'idle', runningSeconds: 0 },
        { state: 'idle', runningSeconds: 0 },
        { state: 'active', runningSeconds: 41.6 },
        { state: 'idle in transaction', runningSeconds: 12 },
      ],
      10,
    );
    expect(line).toBe('database sessions: 1 active, 2 idle, 1 idle in transaction; longest running 42s; pool max 10');
  });

  it('reads sensibly when there are no sessions', () => {
    expect(summarizeSessions([], 10)).toBe('database sessions: none seen; pool max 10');
  });

  it('treats a missing state as unknown', () => {
    expect(summarizeSessions([{ state: null, runningSeconds: null }], 5)).toBe(
      'database sessions: 1 unknown; longest running 0s; pool max 5',
    );
  });
});
