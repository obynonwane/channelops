import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0105_open_default_spaces.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Row = { org_id: string; name: string; open_to_join: boolean };
type Id = Array<{ id: string }>;

describe('0105 open the Default Space of every company', () => {
  it('opens a closed active Default Space only, and the DOWN closes it again', async () => {
    const db = getDb();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql.raw(downPart));
        const stamp = Date.now();
        const makeOrg = async (label: string) => {
          const org = (await tx.execute(
            sql`insert into orgs (name, slug) values (${label}, ${`${label}-${stamp}`}) returning id`,
          )) as unknown as Id;
          const orgId = org[0]?.id ?? '';
          const user = (await tx.execute(
            sql`insert into users (org_id, email, name) values (${orgId}, ${`${label}-${stamp}@mig.test`}, 'Mig') returning id`,
          )) as unknown as Id;
          return { orgId, userId: user[0]?.id ?? '' };
        };
        const add = (o: { orgId: string; userId: string }, name: string, open: boolean, status = 'active') =>
          tx.execute(
            sql`insert into spaces (org_id, name, created_by, open_to_join, status) values (${o.orgId}, ${name}, ${o.userId}, ${open}, ${status})`,
          );

        const closed = await makeOrg('mig-closed');
        await add(closed, 'Default', false);
        await add(closed, 'Marketing', false);
        const archived = await makeOrg('mig-archived');
        await add(archived, 'Default', false, 'archived');
        const open = await makeOrg('mig-open');
        await add(open, 'Default', true);
        const none = await makeOrg('mig-none');
        await add(none, 'Marketing', false);

        const ids = [closed, archived, open, none].map((o) => o.orgId);
        const read = async () => {
          const rows = (await tx.execute(
            sql`select org_id, name, open_to_join from spaces where org_id in (${sql.join(
              ids.map((i) => sql`${i}`),
              sql`, `,
            )}) order by org_id, name`,
          )) as unknown as Row[];
          const byOrg = (o: { orgId: string }) =>
            [...rows].filter((r) => r.org_id === o.orgId).map((r) => `${r.name}:${r.open_to_join}`);
          return [closed, archived, open, none].map(byOrg);
        };

        await tx.execute(sql.raw(up));
        expect(await read()).toEqual([
          ['Default:true', 'Marketing:false'],
          ['Default:false'],
          ['Default:true'],
          ['Marketing:false'],
        ]);

        await tx.execute(sql.raw(downPart));
        expect(await read()).toEqual([
          ['Default:false', 'Marketing:false'],
          ['Default:false'],
          ['Default:true'],
          ['Marketing:false'],
        ]);
        await tx.execute(sql.raw(downPart));
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
