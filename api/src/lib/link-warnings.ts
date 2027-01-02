export type LinkWarning = { code: 'shortener'; message: string };

const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'is.gd']);

const ADDRESS = /https?:\/\/[^\s<>"')\]]+/gi;

/** Shortened links are flagged, not blocked: WhatsApp can treat them as spam, but one is not always wrong. */
export function linkWarnings(text: string): LinkWarning[] {
  const hosts = new Set<string>();
  for (const found of text.match(ADDRESS) ?? []) {
    try {
      const host = new URL(found).hostname.toLowerCase().replace(/^www\./, '');
      if (SHORTENERS.has(host)) hosts.add(host);
    } catch {
      continue;
    }
  }
  return [...hosts].map((host) => ({
    code: 'shortener' as const,
    message: `${host} is a link shortener. WhatsApp can treat shortened links as spam, so use the full address if you can.`,
  }));
}
