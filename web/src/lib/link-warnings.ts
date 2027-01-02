const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'is.gd']);

const ADDRESS = /https?:\/\/[^\s<>"')\]]+/gi;

/** Plain warnings for shortened links in a message. They never block sending: WhatsApp can treat them as spam. */
export function linkWarnings(text: string): string[] {
  const hosts = new Set<string>();
  for (const found of text.match(ADDRESS) ?? []) {
    try {
      const host = new URL(found).hostname.toLowerCase().replace(/^www\./, '');
      if (SHORTENERS.has(host)) hosts.add(host);
    } catch {
      continue;
    }
  }
  return [...hosts].map(
    (host) =>
      `${host} is a link shortener. WhatsApp can treat shortened links as spam, so use the full address if you can.`,
  );
}
