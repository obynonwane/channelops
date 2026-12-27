const FIELD = /\{\{\s*([A-Za-z0-9_]{1,50})\s*(?:\|([^}\n]{0,200}))?\}\}/g;
export const LEGACY_NAMES = new Set(['partner_name', 'org_name', 'sender_name', 'space_name', 'deadline']);

/** The names a message uses, in order of first use, lower case, each with the fallback of its first use. */
export function findFields(text: string): Array<{ name: string; fallback: string | null }> {
  const seen = new Map<string, string | null>();
  for (const m of text.matchAll(FIELD)) {
    const name = (m[1] ?? '').toLowerCase();
    if (!seen.has(name)) seen.set(name, m[2] ?? null);
  }
  return [...seen].map(([name, fallback]) => ({ name, fallback }));
}
