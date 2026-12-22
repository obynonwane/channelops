import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0105_open_default_spaces.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');
const down = downPart;

type Row = { name: string; open_to_join: boolean };

describe('0105 open the Default Space of every company', () => {
  it('opens a closed Default Space and no other Space, and the DOWN closes it again', async () => {
    const db = getDb();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql.raw('DROP TABLE IF EXISTS spaces_opened_by_0105'));
        const org = (await tx.execute(
          sql`insert into orgs (name, slug) values ('mig-0105', ${`mig-0105-${Date.now()}`}) returning id`,
        )) as unknown as Array<{ id: string }>;
        const orgId = org[0]?.id ?? '';
        const user = (await tx.execute(
          sql`insert into users (org_id, email, name) values (${orgId}, ${`mig-${Date.now()}@mig.test`}, 'Mig') returning id`,
        )) as unknown as Array<{ id: string }>;
        const userId = user[0]?.id ?? '';
        const add = (name: string, open: boolean, at: string) =>
          tx.execute(
            sql`insert into spaces (org_id, name, created_by, open_to_join, created_at) values (${orgId}, ${name}, ${userId}, ${open}, ${at}::timestamptz)`,
          );
        await add('Default', false, '2026-01-01T00:00:00Z');
        await add('Marketing', false, '2026-01-02T00:00:00Z');
        const read = async () =>
          [
            ...((await tx.execute(
              sql`select name, open_to_join from spaces where org_id = ${orgId} order by created_at`,
            )) as unknown as Row[]),
          ].map((r) => `${r.name}:${r.open_to_join}`);

        await tx.execute(sql.raw(up));
        expect(await read()).toEqual(['Default:true', 'Marketing:false']);

        await tx.execute(sql.raw(down));
        expect(await read()).toEqual(['Default:false', 'Marketing:false']);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
