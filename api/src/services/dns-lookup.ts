import { Resolver } from 'node:dns/promises';

const NOT_THERE = new Set(['ENOTFOUND', 'ENODATA', 'NXDOMAIN']);

/** The text records at a name, each joined into one string. An empty list when the name has none; null when the lookup itself failed. */
export async function txtRecords(name: string): Promise<string[] | null> {
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  try {
    return (await resolver.resolveTxt(name)).map((parts) => parts.join(''));
  } catch (err) {
    const code = (err as { code?: string }).code ?? '';
    return NOT_THERE.has(code) ? [] : null;
  }
}
