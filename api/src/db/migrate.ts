import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');
const NO_TRANSACTION = /^\s*-- NO TRANSACTION\s*$/m;

async function ensureMigrationsTable(sql: postgres.Sql): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      applied_by TEXT NOT NULL
    )
  `;
}

/** Versions (file names without .sql) of every migration shipped in this build, sorted. */
export function migrationVersionsOnDisk(): string[] {
  return getMigrationFiles().map((f) => f.replace('.sql', ''));
}

function getMigrationFiles(dir = MIGRATIONS_DIR): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

function parseSqlSection(content: string, direction: 'up' | 'down'): string {
  const downMarker = /^-- DOWN\s*$/m;
  const parts = content.split(downMarker);

  if (direction === 'up') {
    const upSection = (parts[0] ?? '').replace(/^-- UP\s*$/m, '').trim();
    if (!upSection) throw new Error('Empty or missing UP section');
    return upSection;
  }

  const downSection = (parts[1] ?? '').trim();
  if (!downSection) throw new Error('Empty or missing DOWN section');
  return downSection;
}

/**
 * A migration whose first line is `-- NO TRANSACTION` runs each statement of UP, and of DOWN, on its own outside a
 * transaction, for `CREATE INDEX CONCURRENTLY`. Every statement ends with `;` at the end of a line (a comment may
 * follow it) and holds no dollar-quoted body.
 *
 * Such a migration is not atomic: a failure leaves the statements before it applied and an invalid index it was
 * building. Write every statement so it can run again (`IF NOT EXISTS`, `IF EXISTS`), drop an invalid index, then run
 * again. Keep the file to index work.
 */
function runsOutsideTransaction(content: string): boolean {
  return NO_TRANSACTION.test(content.split('\n', 1)[0] ?? '');
}

function statementsOf(sqlText: string): string[] {
  if (sqlText.includes('$$')) {
    throw new Error('A NO TRANSACTION migration cannot hold a dollar-quoted body ($$); move it to its own migration.');
  }
  return sqlText
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .replace(/;[ \t]*--.*$/gm, ';')
    .split(/;[ \t]*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

interface LockOptions {
  lockTimeoutMs: number;
  lockRetries: number;
  retryPauseMs: number;
  holderMinAgeSeconds: number;
  endStuckAfterHours: number;
}

const LOCK_DEFAULTS: LockOptions = {
  lockTimeoutMs: 10_000,
  lockRetries: 6,
  retryPauseMs: 5_000,
  holderMinAgeSeconds: 5,
  endStuckAfterHours: 0,
};
const LOCK_NOT_AVAILABLE = '55P03';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function describeOpenTransactions(sql: postgres.Sql, minAgeSeconds: number): Promise<string> {
  const rows = await sql<{ pid: number; state: string; age: string; who: string }[]>`
    SELECT pid, state, (now() - xact_start)::text AS age, concat_ws('/', usename, application_name) AS who
    FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND xact_start IS NOT NULL
      AND xact_start < now() - make_interval(secs => ${minAgeSeconds})
    ORDER BY xact_start LIMIT 10
  `;
  if (rows.length === 0)
    return `No session visible to this database role has had a transaction open for more than ${minAgeSeconds} seconds.`;
  return rows.map((r) => `pid ${r.pid} (${r.who}) is ${r.state}, transaction open for ${r.age}`).join('; ');
}

function lockOptions(given: Partial<LockOptions>): LockOptions {
  const pick = (key: keyof LockOptions): number => {
    const value = given[key] ?? LOCK_DEFAULTS[key];
    if (!Number.isFinite(value) || value < 0) throw new Error(`Migration option ${key} must be a number of 0 or more.`);
    return value;
  };
  return {
    lockTimeoutMs: pick('lockTimeoutMs'),
    lockRetries: pick('lockRetries'),
    retryPauseMs: pick('retryPauseMs'),
    holderMinAgeSeconds: pick('holderMinAgeSeconds'),
    endStuckAfterHours: pick('endStuckAfterHours'),
  };
}

/**
 * Ends client sessions that have had a transaction open for hours: none of this app's does legitimately. Backups
 * (pg_dump, pg_basebackup) and server workers are left alone. Returns how many were ended.
 */
async function endStuckSessions(sql: postgres.Sql, hours: number): Promise<number> {
  const rows = await sql<{ pid: number; who: string; age: string; ok: boolean }[]>`
    SELECT pid, concat_ws('/', usename, application_name) AS who, (now() - xact_start)::text AS age,
           pg_terminate_backend(pid) AS ok
    FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend'
      AND application_name NOT IN ('pg_dump', 'pg_basebackup', 'pg_restore') AND xact_start IS NOT NULL
      AND xact_start < now() - make_interval(secs => ${hours * 3600})
  `;
  const ended = rows.filter((r) => r.ok);
  console.log(
    `  checked  sessions with a transaction open over ${hours} h: ${rows.length} found, ${ended.length} ended`,
  );
  for (const r of rows) {
    const verb = r.ok ? 'ended   ' : 'gone     ';
    console.log(`  ${verb} pid ${r.pid} (${r.who}), transaction open for ${r.age}`);
  }
  return ended.length;
}

async function tryEndStuck(sql: postgres.Sql, hours: number): Promise<boolean> {
  try {
    return (await endStuckSessions(sql, hours)) > 0;
  } catch (err) {
    console.log(`  could not end stuck sessions with this database role: ${(err as Error).message}`);
    return false;
  }
}

async function lockFailure(sql: postgres.Sql, version: string, attempt: number, lock: LockOptions): Promise<Error> {
  const holders = await describeOpenTransactions(sql, lock.holderMinAgeSeconds).catch(
    () => 'The other sessions could not be read with this database role.',
  );
  return new Error(
    `Migration ${version} could not get a lock after ${attempt} tries of ${lock.lockTimeoutMs} ms. Nothing was changed. ${holders}`,
  );
}

async function applyInTransaction(sql: postgres.Sql, upSql: string, version: string, lock: LockOptions) {
  for (let attempt = 1; ; attempt++) {
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL lock_timeout = ${Math.floor(lock.lockTimeoutMs)}`);
        await tx.unsafe(upSql);
        await tx`INSERT INTO schema_migrations (version, applied_by) VALUES (${version}, 'runner') ON CONFLICT (version) DO NOTHING`;
      });
      return;
    } catch (err) {
      if ((err as { code?: string }).code !== LOCK_NOT_AVAILABLE) throw err;
      if (lock.endStuckAfterHours > 0 && (await tryEndStuck(sql, lock.endStuckAfterHours))) continue;
      if (attempt >= lock.lockRetries) throw await lockFailure(sql, version, attempt, lock);
      console.log(`  waiting  ${version}: a lock is held by another session, try ${attempt} of ${lock.lockRetries}`);
      await sleep(lock.retryPauseMs);
    }
  }
}

async function applyUp(sql: postgres.Sql, version: string, content: string, lock: LockOptions): Promise<void> {
  const upSql = parseSqlSection(content, 'up');
  const record = (q: postgres.Sql) =>
    q`INSERT INTO schema_migrations (version, applied_by) VALUES (${version}, 'runner') ON CONFLICT (version) DO NOTHING`;
  if (runsOutsideTransaction(content)) {
    for (const statement of statementsOf(upSql)) await sql.unsafe(statement);
    await record(sql);
    return;
  }
  await applyInTransaction(sql, upSql, version, lock);
}

async function migrateUp(sql: postgres.Sql, dir: string, files: string[], lock: LockOptions): Promise<void> {
  const rows = await sql<{ version: string }[]>`
    SELECT version FROM schema_migrations
  `;
  const applied = new Set(rows.map((r) => r.version));

  for (const file of files) {
    const version = file.replace('.sql', '');
    if (applied.has(version)) continue;

    const content = fs.readFileSync(path.join(dir, file), 'utf-8');
    await applyUp(sql, version, content, lock);

    console.log(`  applied  ${version}`);
  }
}

async function migrateDown(sql: postgres.Sql, dir: string, files: string[], steps: number): Promise<void> {
  const rows = await sql<{ version: string }[]>`
    SELECT version FROM schema_migrations
    ORDER BY applied_at DESC, version DESC
    LIMIT ${steps}
  `;

  for (const { version } of rows) {
    const file = files.find((f) => f.startsWith(version));
    if (!file) throw new Error(`Migration file not found for version: ${version}`);

    const content = fs.readFileSync(path.join(dir, file), 'utf-8');
    const downSql = parseSqlSection(content, 'down');

    // Run DOWN outside a transaction first so table drops complete cleanly,
    // then remove the tracking row (schema_migrations should still exist;
    // 0001's DOWN intentionally does not drop it).
    if (runsOutsideTransaction(content)) for (const statement of statementsOf(downSql)) await sql.unsafe(statement);
    else await sql.unsafe(downSql);

    try {
      await sql`DELETE FROM schema_migrations WHERE version = ${version}`;
    } catch {
      // schema_migrations may have been dropped (e.g. full wipe) — that is fine.
    }

    console.log(`  rolled back  ${version}`);
  }
}

export async function runMigrations(
  connectionString: string,
  direction: 'up' | 'down' = 'up',
  steps = 999,
  options: { dir?: string } & Partial<LockOptions> = {},
): Promise<void> {
  const sql = postgres(connectionString, { max: 1 });
  const dir = options.dir ?? MIGRATIONS_DIR;

  try {
    await ensureMigrationsTable(sql);
    const files = getMigrationFiles(dir);
    if (direction === 'up') await migrateUp(sql, dir, files, lockOptions(options));
    else await migrateDown(sql, dir, files, steps);
  } finally {
    await sql.end();
  }
}

// ─── CLI entry point ────────────────────────────────────────────────────────
// Usage:
//   npm run migrate              → apply all pending migrations
//   npm run migrate:down         → roll back the most recent migration
//   npm run migrate:down -- --steps 3  → roll back the last 3 migrations

const isMain = process.argv[1] === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const direction = (args[0] ?? 'up') as 'up' | 'down';

  // Parse --steps N flag (default: apply-all for up, roll-back-one for down)
  const stepsIdx = args.indexOf('--steps');
  const stepsDefault = direction === 'down' ? 1 : 999;
  const steps =
    stepsIdx !== -1 && args[stepsIdx + 1] !== undefined ? parseInt(args[stepsIdx + 1] ?? '1', 10) : stepsDefault;

  const connectionString = process.env['DATABASE_URL'];

  if (!connectionString) {
    console.error('DATABASE_URL environment variable is required');
    process.exit(1);
  }

  if (direction !== 'up' && direction !== 'down') {
    console.error(`Unknown direction "${direction}". Use "up" or "down".`);
    process.exit(1);
  }

  console.log(`running migrations ${direction}${direction === 'down' ? ` (steps: ${steps})` : ''}...`);

  const stuckHours = Number(process.env['MIGRATE_END_STUCK_SESSIONS_HOURS'] || 0);
  if (stuckHours !== 0 && !(stuckHours >= 1)) {
    console.error('MIGRATE_END_STUCK_SESSIONS_HOURS must be empty, 0 (off) or a number of hours of 1 or more.');
    process.exit(1);
  }

  console.log(`ending stuck sessions: ${stuckHours > 0 ? `on, after ${stuckHours} h` : 'off'}`);

  runMigrations(connectionString, direction, steps, { endStuckAfterHours: stuckHours })
    .then(() => {
      console.log('done');
      process.exit(0);
    })
    .catch((err) => {
      console.error('migration failed:', err);
      process.exit(1);
    });
}
