import { audiences, type Audience } from './api';
import { ALL_PAGE_SIZE, readAllPages } from './read-all-pages';

/** Every audience, read a page at a time, for the pickers that suggest or look up a name. */
export async function allAudiences(): Promise<Audience[]> {
  const { items } = await readAllPages(
    (cursor) => audiences.list({ limit: ALL_PAGE_SIZE, cursor }),
    (page) => page.audiences,
  );
  return items;
}
