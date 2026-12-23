export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;

/** Adds the tags typed in `text` to `current`: trimmed, no blanks, no repeats whatever the capitals, within the limits. */
export function addTags(current: string[], text: string): string[] {
  const next = [...current];
  for (const raw of text.split(/[;,]/)) {
    const tag = raw.trim().slice(0, MAX_TAG_LENGTH);
    if (!tag || next.length >= MAX_TAGS) continue;
    if (!next.some((t) => t.toLowerCase() === tag.toLowerCase())) next.push(tag);
  }
  return next;
}
