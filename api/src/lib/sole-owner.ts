/**
 * A chat id is only unique within one organisation. When a platform delivers a message for a chat that more than one
 * organisation monitors, nothing says whose it is, so it is attributed to none.
 */
export function soleOwner<T extends { orgId: string }>(channels: T[]): T | undefined {
  const [first] = channels;
  return first && channels.every((c) => c.orgId === first.orgId) ? first : undefined;
}

/** One channel for each organisation that has the chat, so a message in a shared chat is kept for all of them. */
export function onePerOrg<T extends { orgId: string }>(channels: T[]): T[] {
  const seen = new Set<string>();
  return channels.filter((c) => !seen.has(c.orgId) && seen.add(c.orgId));
}
