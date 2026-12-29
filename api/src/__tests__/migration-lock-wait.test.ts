/**
 * A migration that has to wait for a table lock gives up quickly, tries again, and says who holds things up.
 * Requires a live DATABASE_URL.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { runMigrations } from '../db/migrate.js';

const URL = process.env['DATABASE_URL'] ?? '';
const FAST = { lockTimeoutMs: 200, lockRetries: 3, retryPauseMs: 100 };
let dir = '';
let sql: postgres.Sql;
let holder: postgres.Sql;

async function clean() {
  await sql`DROP TABLE IF EXISTS lock_wait_probe`;
  await sql`DELETE FROM schema_migrations WHERE version ~ '^9010_'`;
}

beforeAll(async () => {
  sql = postgres(URL, { max: 1 });
  holder = postgres(URL, { max: 1 });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
  await clean();
  await sql`CREATE TABLE lock_wait_probe (id int)`;
  fs.writeFileSync(
    path.join(dir, '9010_lock_wait_probe.sql'),
    `-- UP\nALTER TABLE lock_wait_probe ADD COLUMN note TEXT;\n\n-- DOWN\nALTER TABLE lock_wait_probe DROP COLUMN note;\n`,
  );
});

afterAll(async () => {
  await clean();
  await sql.end();
  await holder.end();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('a migration that meets a locked table', () => {
  it('fails with the sessions holding transactions open and changes nothing', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const open = holder.begin(async (tx) => {
      await tx`LOCK TABLE lock_wait_probe IN ACCESS EXCLUSIVE MODE`;
      await held;
    });
    await new Promise((r) => setTimeout(r, 6_000));
    await expect(runMigrations(URL, 'up', 999, { dir, ...FAST })).rejects.toThrow(
      /could not get a table lock after 3 tries.*Nothing was changed.*transaction open for/,
    );
    const cols = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'lock_wait_probe'`;
    expect(cols.map((c) => c.column_name)).toEqual(['id']);
    release();
    await open;
  }, 30_000);

  it('applies once the lock is gone', async () => {
    await runMigrations(URL, 'up', 999, { dir, ...FAST });
    const cols = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'lock_wait_probe'`;
    expect(cols.map((c) => c.column_name)).toContain('note');
  });
});
