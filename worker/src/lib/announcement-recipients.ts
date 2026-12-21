/**
 * A live send goes to the channels that have a delivery row, written when the announcement was approved (ADR 0027).
 * A channel added later is never reached; a test send goes to every test channel of the Space.
 */
export function channelsToSendTo<T extends { id: string }>(
  candidates: T[],
  env: 'live' | 'test',
  deliveryChannelIds: string[],
): T[] {
  if (env === 'test') return candidates;
  const stored = new Set(deliveryChannelIds);
  return candidates.filter((ch) => stored.has(ch.id));
}
