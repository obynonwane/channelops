const PAGE = 100;
const MAX_PAGES = 50;

export const ALL_PAGE_SIZE = PAGE;

/** Reads every page of a list that a picker or a rule needs whole, and says so when there are more than 50 pages. */
export async function readAllPages<P extends { nextCursor?: string | null | undefined }, T>(
  fetchPage: (cursor: string | undefined) => Promise<P>,
  itemsOf: (page: P) => T[],
): Promise<{ items: T[]; first: P }> {
  const items: T[] = [];
  let cursor: string | undefined;
  let first: P | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await fetchPage(cursor);
    first ??= result;
    items.push(...itemsOf(result));
    if (!result.nextCursor) return { items, first };
    cursor = result.nextCursor;
  }
  throw new Error('There are more rows than can be read at once.');
}
