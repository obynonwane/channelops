import { audiences, type Audience } from './api';

const PAGE = 100;
const MAX_PAGES = 50;

/** Every audience, read a page at a time, for the pickers that suggest or look up a name. */
export async function allAudiences(): Promise<Audience[]> {
  const found: Audience[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await audiences.list({ limit: PAGE, cursor });
    found.push(...result.audiences);
    if (!result.nextCursor) return found;
    cursor = result.nextCursor;
  }
  throw new Error('There are more audiences than can be read at once.');
}
