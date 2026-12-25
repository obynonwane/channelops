import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0118_template_spaces.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Id = Array<{ id: string }>;

describe('0118 templates can belong to a Space', () => {
  it('leaves every existing template shared, and the DOWN removes the column again', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx.execute(sql.raw(downPart));
        const stamp = Date.now();
        const org = (await tx.execute(
          sql`insert into orgs (name, slug) values ('mig-tpl', ${`mig-tpl-${stamp}`}) returning id`,
        )) as unknown as Id;
        const orgId = org[0]?.id ?? '';
        const user = (await tx.execute(
          sql`insert into users (org_id, email, name) values (${orgId}, ${`mig-tpl-${stamp}@mig.test`}, 'Mig') returning id`,
        )) as unknown as Id;
        const userId = user[0]?.id ?? '';
        await tx.execute(
          sql`insert into announcement_templates (org_id, created_by, name, source, visibility) values (${orgId}, ${userId}, 'Shared', 'x', 'org'), (${orgId}, ${userId}, 'Mine', 'x', 'personal')`,
        );
        await tx.execute(sql.raw(up));
        const rows = (await tx.execute(
          sql`select name, space_id from announcement_templates where org_id = ${orgId} order by name`,
        )) as unknown as Array<{ name: string; space_id: string | null }>;
        expect(rows).toEqual([
          { name: 'Mine', space_id: null },
          { name: 'Shared', space_id: null },
        ]);
        await tx.execute(sql.raw(downPart));
        const columns = (await tx.execute(
          sql`select column_name from information_schema.columns where table_name = 'announcement_templates' and column_name = 'space_id'`,
        )) as unknown as unknown[];
        expect(columns).toHaveLength(0);
        await tx.execute(sql.raw(up));
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
