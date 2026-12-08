export type ChannelHealth = {
  healthStatus?: 'connected' | 'disconnected' | string;
  status?: string;
};

const FAILING = new Set(['circuit_open', 'failing', 'error']);

/** A channel needs attention when it is disconnected or its sends are failing. One that nobody has checked is fine. */
export const isUnhealthy = (c: ChannelHealth) => c.healthStatus === 'disconnected' || FAILING.has(c.status ?? '');

/** How long ago, in plain words. */
export function timeSince(iso: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`;
  if (minutes < 60) return unit(minutes, 'minute');
  if (minutes < 60 * 24) return unit(Math.floor(minutes / 60), 'hour');
  return unit(Math.floor(minutes / (60 * 24)), 'day');
}
