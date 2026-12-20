import { sql } from 'drizzle-orm';
import { partners } from '../db/index.js';

/** Remove marks a partner suppressed in its meta; it stays for history but is left out of lists and search. */
export const partnerNotRemoved = () => sql`coalesce(${partners.meta}->>'suppressed', 'false') <> 'true'`;
