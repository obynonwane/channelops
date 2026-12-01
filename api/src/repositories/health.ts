import { sql } from 'drizzle-orm';
import type { Db } from '../db/index.js';

export { migrationVersionsOnDisk } from '../db/migrate.js';

/** Resolves when the database answers a trivial query. */
export async function pingDatabase(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}

/** Versions already recorded in schema_migrations. */
export async function listAppliedMigrationVersions(db: Db): Promise<string[]> {
  const rows = await db.execute<{ version: string }>(sql`select version from schema_migrations`);
  return Array.from(rows).map((r) => r.version);
}
