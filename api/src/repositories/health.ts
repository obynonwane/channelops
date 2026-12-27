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

/** Whether the role the api switches to under TENANT_RLS exists, may be assumed by this connection and can read the org tables. */
export async function tenantRoleReady(db: Db): Promise<boolean> {
  const rows = await db.execute<{ ok: boolean }>(sql`
    select exists (select 1 from pg_roles where rolname = 'channelops_app' and not rolbypassrls)
      and pg_has_role(current_user, 'channelops_app', 'member')
      and has_table_privilege('channelops_app', 'announcements', 'SELECT,INSERT,UPDATE,DELETE')
      and (select relrowsecurity from pg_class where oid = 'public.announcements'::regclass) as ok`);
  return Array.from(rows)[0]?.ok === true;
}

/** This database's sessions with their state and how long the current query has run, or how long an open transaction has sat idle. Idle sessions report no running time. */
export async function readDatabaseSessions(
  db: Db,
): Promise<Array<{ state: string | null; runningSeconds: number | null }>> {
  const rows = await db.execute<{ state: string | null; running: string | null }>(sql`
    select state,
      case when state = 'idle' then null
        when state like 'idle in transaction%' then extract(epoch from now() - state_change)::text
        else extract(epoch from now() - query_start)::text end as running
    from pg_stat_activity
    where datname = current_database() and pid <> pg_backend_pid() and state is not null`);
  return Array.from(rows).map((r) => ({
    state: r.state,
    runningSeconds: r.running === null ? null : Number(r.running),
  }));
}
