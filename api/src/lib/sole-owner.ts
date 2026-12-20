/**
 * A chat id is only unique within one organisation, and a webhook names only the chat. A caller that must act for one
 * organisation (a bounce, a LINE reply) uses soleOwner, which refuses when several organisations have the chat. A caller
 * that may store the same message for every organisation that has the chat uses onePerOrg.
 */
export function soleOwner<T extends { orgId: string }>(channels: T[]): T | undefined {
  const [first] = channels;
  return first && channels.every((c) => c.orgId === first.orgId) ? first : undefined;
}

export function onePerOrg<T extends { orgId: string }>(channels: T[]): T[] {
  const seen = new Set<string>();
  const kept: T[] = [];
  for (const c of channels) {
    if (seen.has(c.orgId)) continue;
    seen.add(c.orgId);
    kept.push(c);
  }
  return kept;
}
