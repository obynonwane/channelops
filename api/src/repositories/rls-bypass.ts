import { sql } from 'drizzle-orm';
import type { Db } from '../db/index.js';

/**
 * Turns row-level security off or on for the connection. Only for endpoints that cannot carry an organisation: public
 * token links and staff routes. A failure is ignored, as the setting does not exist on a database without those policies.
 */
export async function setRlsBypass(db: Db, on: boolean) {
  try {
    await db.execute(sql`SELECT set_config('app.admin_bypass', ${on ? 'true' : 'false'}, false)`);
  } catch {
    /* non-fatal */
  }
}
