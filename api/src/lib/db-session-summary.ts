export interface SessionRow {
  state: string | null;
  runningSeconds: number | null;
}

const ORDER = ['active', 'idle', 'idle in transaction'];

function rank(state: string): number {
  const i = ORDER.indexOf(state);
  return i === -1 ? ORDER.length : i;
}

/** One log line about the database sessions: counts by state, the longest running one, and the pool size. No connection details. */
export function summarizeSessions(rows: SessionRow[], poolMax: number): string {
  if (rows.length === 0) return `database sessions: none seen; pool max ${poolMax}`;
  const counts = new Map<string, number>();
  for (const r of rows) {
    const state = r.state && r.state.length > 0 ? r.state : 'unknown';
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  const parts = [...counts.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([state, n]) => `${n} ${state}`);
  const longest = Math.round(Math.max(0, ...rows.map((r) => r.runningSeconds ?? 0)));
  return `database sessions: ${parts.join(', ')}; longest running ${longest}s; pool max ${poolMax}`;
}
