export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;

/** Tags typed into a cell or box: trimmed, blanks and over-long tags dropped, repeats (any capitals) kept once, at most 20. */
export function normaliseTags(cell: string): string[] {
  const seen = new Map<string, string>();
  for (const raw of cell.split(/[;,]/)) {
    const tag = raw.trim();
    if (tag && tag.length <= MAX_TAG_LENGTH && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
  }
  return [...seen.values()].slice(0, MAX_TAGS);
}
