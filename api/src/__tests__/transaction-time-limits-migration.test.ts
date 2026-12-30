import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0142_transaction_time_limits.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Row = { setconfig: string[] | null };
const OURS = /^(idle_in_transaction_session_timeout|transaction_timeout)=/;
const limits = async (tx: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }) =>
  (
    (await tx.execute(
      sql`SELECT setconfig FROM pg_db_role_setting WHERE setrole = 0 AND setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    )) as unknown as Row[]
  )
    .flatMap((r) => r.setconfig ?? [])
    .filter((c) => OURS.test(c));

describe('0142 the database limits how long a transaction can stay open', () => {
  it('sets the idle limit, sets the transaction limit on PostgreSQL 17 or later, and the DOWN removes them', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx.execute(sql.raw(downPart));
        expect(await limits(tx)).toEqual([]);

        await tx.execute(sql.raw(up));
        const set = await limits(tx);
        expect(set).toContain('idle_in_transaction_session_timeout=10min');
        const version = (
          (await tx.execute(sql`SHOW server_version_num`)) as unknown as { server_version_num: string }[]
        )[0];
        if (Number(version?.server_version_num) >= 170000) expect(set).toContain('transaction_timeout=60min');

        await tx.execute(sql.raw(downPart));
        expect(await limits(tx)).toEqual([]);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
