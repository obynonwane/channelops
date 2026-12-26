/**
 * A migration whose first line is `-- NO TRANSACTION` runs outside a transaction, one statement at a time, so
 * `CREATE INDEX CONCURRENTLY` works. Requires a live DATABASE_URL.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { runMigrations } from '../db/migrate.js';

const URL = process.env['DATABASE_URL'] ?? '';
const VERSION = '9001_no_transaction_probe';
let dir = '';
let sql: postgres.Sql;

const write = (name: string, body: string) => fs.writeFileSync(path.join(dir, `${name}.sql`), body);

async function clean() {
  await sql`DROP TABLE IF EXISTS migration_probe`;
  await sql`DELETE FROM schema_migrations WHERE version LIKE '9001_%' OR version LIKE '9002_%'`;
}

beforeAll(async () => {
  sql = postgres(URL, { max: 1 });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
  await clean();
});

afterAll(async () => {
  await clean();
  await sql.end();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('a migration marked NO TRANSACTION', () => {
  it('builds an index concurrently and is recorded as applied', async () => {
    write(
      VERSION,
      `-- NO TRANSACTION
-- UP
CREATE TABLE migration_probe (id int);
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS migration_probe_id_uniq ON migration_probe (id);

-- DOWN
DROP INDEX IF EXISTS migration_probe_id_uniq;
DROP TABLE IF EXISTS migration_probe;
`,
    );
    await runMigrations(URL, 'up', 999, { dir });
    const index = await sql`SELECT indexname FROM pg_indexes WHERE indexname = 'migration_probe_id_uniq'`;
    expect(index).toHaveLength(1);
    const valid = await sql`
      SELECT i.indisvalid FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = 'migration_probe_id_uniq'`;
    expect(valid[0]?.['indisvalid']).toBe(true);
    const recorded = await sql`SELECT version FROM schema_migrations WHERE version = ${VERSION}`;
    expect(recorded).toHaveLength(1);
  });

  it('is still undone by DOWN', async () => {
    await runMigrations(URL, 'down', 1, { dir });
    const index = await sql`SELECT indexname FROM pg_indexes WHERE indexname = 'migration_probe_id_uniq'`;
    expect(index).toHaveLength(0);
    expect(await sql`SELECT version FROM schema_migrations WHERE version = ${VERSION}`).toHaveLength(0);
  });

  it('leaves a migration without the marker inside one transaction: a failing statement undoes the rest', async () => {
    write(
      '9002_plain_probe',
      `-- UP
CREATE TABLE migration_probe (id int);
SELECT 1/0;

-- DOWN
DROP TABLE IF EXISTS migration_probe;
`,
    );
    fs.rmSync(path.join(dir, `${VERSION}.sql`));
    await expect(runMigrations(URL, 'up', 999, { dir })).rejects.toThrow();
    expect(await sql`SELECT to_regclass('migration_probe')::text AS t`).toEqual([{ t: null }]);
  });
});
