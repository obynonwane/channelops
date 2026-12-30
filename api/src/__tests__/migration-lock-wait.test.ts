/**
 * A migration that has to wait for a table lock gives up quickly, tries again, and says who holds things up.
 * Requires a live DATABASE_URL.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { runMigrations } from '../db/migrate.js';

const URL = process.env['DATABASE_URL'] ?? '';
const FAST = { lockTimeoutMs: 200, lockRetries: 3, retryPauseMs: 100, holderMinAgeSeconds: 0 };
let dir = '';
let sql: postgres.Sql;
let holder: postgres.Sql;

async function clean() {
  await sql`DROP TABLE IF EXISTS lock_wait_probe`;
  await sql`DELETE FROM schema_migrations WHERE version ~ '^901[01]_'`;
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

function holdLock(client: postgres.Sql = holder) {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  const started = new Promise<void>((resolve) => {
    void client
      .begin(async (tx) => {
        await tx`LOCK TABLE lock_wait_probe IN ACCESS EXCLUSIVE MODE`;
        resolve();
        await held;
      })
      .catch(() => undefined);
  });
  return { release, started };
}

const columns = async () =>
  (await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'lock_wait_probe'`).map(
    (c) => c.column_name,
  );

describe('a migration that meets a locked table', () => {
  it('fails with the sessions holding transactions open and changes nothing', async () => {
    const lock = holdLock();
    await lock.started;
    try {
      await expect(runMigrations(URL, 'up', 999, { dir, ...FAST })).rejects.toThrow(
        /could not get a lock after 3 tries.*Nothing was changed.*transaction open for/,
      );
      expect(await columns()).toEqual(['id']);
    } finally {
      lock.release();
    }
  }, 30_000);

  it('applies when the lock is released between tries', async () => {
    const lock = holdLock();
    await lock.started;
    setTimeout(lock.release, 500);
    await runMigrations(URL, 'up', 999, { dir, ...FAST, lockRetries: 10 });
    expect(await columns()).toContain('note');
  }, 30_000);

  it('ends a session stuck in a transaction when asked, then applies', async () => {
    await sql`ALTER TABLE lock_wait_probe DROP COLUMN IF EXISTS note`;
    await sql`DELETE FROM schema_migrations WHERE version = '9010_lock_wait_probe'`;
    const victim = postgres(URL, { max: 1 });
    const lock = holdLock(victim);
    await lock.started;
    for (let i = 0; i < 100; i++) {
      const [old] =
        await sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE xact_start < now() - interval '1.2 seconds' AND query LIKE 'LOCK TABLE lock_wait_probe%'`;
      if ((old?.n ?? 0) > 0) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await runMigrations(URL, 'up', 999, { dir, ...FAST, endStuckAfterHours: 0.0003 });
    expect(await columns()).toContain('note');
    lock.release();
    await victim.end({ timeout: 1 }).catch(() => undefined);
  }, 30_000);

  it('says how many sessions it found and ended', async () => {
    await sql`ALTER TABLE lock_wait_probe DROP COLUMN IF EXISTS note`;
    await sql`DELETE FROM schema_migrations WHERE version = '9010_lock_wait_probe'`;
    const lock = holdLock();
    await lock.started;
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await expect(runMigrations(URL, 'up', 999, { dir, ...FAST, endStuckAfterHours: 1 })).rejects.toThrow();
      expect(log.mock.calls.some((c) => /0 found, 0 ended/.test(String(c[0])))).toBe(true);
    } finally {
      log.mockRestore();
      lock.release();
    }
  }, 30_000);

  it('leaves a session younger than the limit alone', async () => {
    await sql`ALTER TABLE lock_wait_probe DROP COLUMN IF EXISTS note`;
    await sql`DELETE FROM schema_migrations WHERE version = '9010_lock_wait_probe'`;
    const lock = holdLock();
    await lock.started;
    try {
      await expect(runMigrations(URL, 'up', 999, { dir, ...FAST, endStuckAfterHours: 1 })).rejects.toThrow(
        /could not get a lock/,
      );
    } finally {
      lock.release();
    }
  }, 30_000);

  it('does not retry an error that is not a lock wait', async () => {
    fs.writeFileSync(path.join(dir, '9011_bad.sql'), '-- UP\nSELEC 1;\n\n-- DOWN\nSELECT 1;\n');
    await expect(runMigrations(URL, 'up', 999, { dir, ...FAST })).rejects.toThrow(/syntax error/);
  });
});
