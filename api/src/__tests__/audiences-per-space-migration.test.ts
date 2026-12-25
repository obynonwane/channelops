import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0117_audiences_per_space.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Id = Array<{ id: string }>;
type Pair = { channel: string; label: string };

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/** The migration changes tables other test files use, so `npm test` runs this file alone, after the others (vitest.config.ts). */
async function rolledBack(scenario: (tx: Tx) => Promise<void>) {
  await expect(getDb().transaction(scenario)).rejects.toThrow('rollback');
}

describe('0117 audiences belong to a Space', () => {
  it('gives every live channel an audience of each of its Spaces, and the DOWN folds the copies back', async () => {
    await rolledBack(async (tx) => {
      await tx.execute(sql.raw(downPart));
      const stamp = Date.now();
      const one = async (q: ReturnType<typeof sql>) => ((await tx.execute(q)) as unknown as Id)[0]?.id ?? '';

      const orgId = await one(sql`insert into orgs (name, slug) values ('mig', ${`mig-aud-${stamp}`}) returning id`);
      const userId = await one(
        sql`insert into users (org_id, email, name) values (${orgId}, ${`mig-aud-${stamp}@mig.test`}, 'Mig') returning id`,
      );
      const space = (name: string, at: string) =>
        one(
          sql`insert into spaces (org_id, name, created_by, created_at) values (${orgId}, ${name}, ${userId}, ${at}::timestamptz) returning id`,
        );
      const spaceA = await space('A', '2026-01-01');
      const spaceB = await space('B', '2026-02-01');
      const spaceC = await space('C', '2026-03-01');

      const conn = await one(
        sql`insert into platform_connections (org_id, platform, name) values (${orgId}, 'slack', 'ws') returning id`,
      );
      const channel = async (name: string, env: string, inSpaces: string[]) => {
        const id = await one(
          sql`insert into channels (org_id, platform_connection_id, platform, external_id, name, env) values (${orgId}, ${conn}, 'slack', ${name}, ${name}, ${env}) returning id`,
        );
        for (const s of inSpaces) {
          await tx.execute(
            sql`insert into channel_space_assignments (channel_id, space_id, assigned_by) values (${id}, ${s}, ${userId})`,
          );
        }
        return id;
      };
      const audience = (name: string) =>
        one(sql`insert into audiences (org_id, name) values (${orgId}, ${name}) returning id`);
      const label = (channelId: string, audienceId: string) =>
        tx.execute(sql`insert into channel_audiences (channel_id, audience_id) values (${channelId}, ${audienceId})`);

      const sales = await audience('Sales');
      const ops = await audience('Ops');
      const legacy = await audience('Legacy');
      const unused = await audience('Unused');

      const onlyA = await channel('only-a', 'live', [spaceA]);
      const inAandB = await channel('a-and-b', 'live', [spaceA, spaceB]);
      const noSpace = await channel('no-space', 'live', []);
      const testInC = await channel('test-c', 'test', [spaceC]);
      await label(onlyA, sales);
      await label(inAandB, sales);
      await label(inAandB, ops);
      await label(noSpace, sales);
      await label(testInC, legacy);

      const note = await one(
        sql`insert into announcements (org_id, space_id, title, source, created_by) values (${orgId}, ${spaceB}, 't', 's', ${userId}) returning id`,
      );
      await tx.execute(
        sql`insert into announcement_audiences (announcement_id, audience_id) values (${note}, ${sales})`,
      );
      await tx.execute(
        sql`insert into connection_audiences (connection_id, audience_id, org_id) values (${conn}, ${sales}, ${orgId})`,
      );

      const channelLabels = async (): Promise<string[]> => {
        const rows = (await tx.execute(
          sql`select c.name as channel, au.name || coalesce('@' || sp.name, '') as label
                from channel_audiences ca
                join channels c on c.id = ca.channel_id
                join audiences au on au.id = ca.audience_id
                left join spaces sp on sp.id = (select to_jsonb(au) ->> 'space_id')::uuid
                where c.org_id = ${orgId} order by 1, 2`,
        )) as unknown as Pair[];
        return rows.map((r) => `${r.channel}:${r.label}`);
      };
      const audienceRows = async (): Promise<string[]> => {
        const rows = (await tx.execute(
          sql`select au.name || coalesce('@' || sp.name, '') as label
                from audiences au left join spaces sp on sp.id = (to_jsonb(au) ->> 'space_id')::uuid
                where au.org_id = ${orgId} order by 1`,
        )) as unknown as Array<{ label: string }>;
        return rows.map((r) => r.label);
      };
      const announcementLabels = async (): Promise<string[]> => {
        const rows = (await tx.execute(
          sql`select au.name || coalesce('@' || sp.name, '') as label
                from announcement_audiences aa
                join audiences au on au.id = aa.audience_id
                left join spaces sp on sp.id = (to_jsonb(au) ->> 'space_id')::uuid
                where aa.announcement_id = ${note}`,
        )) as unknown as Array<{ label: string }>;
        return rows.map((r) => r.label);
      };
      const connectionLabels = async (): Promise<string[]> => {
        const rows = (await tx.execute(
          sql`select au.name || coalesce('@' || sp.name, '') as label
                from connection_audiences cx
                join audiences au on au.id = cx.audience_id
                left join spaces sp on sp.id = (to_jsonb(au) ->> 'space_id')::uuid
                where cx.connection_id = ${conn} order by 1`,
        )) as unknown as Array<{ label: string }>;
        return rows.map((r) => r.label);
      };

      await tx.execute(sql.raw(up));

      expect(await audienceRows()).toEqual(['Legacy@A', 'Ops@A', 'Ops@B', 'Sales@A', 'Sales@B', 'Unused@A']);
      expect(await channelLabels()).toEqual([
        'a-and-b:Ops@A',
        'a-and-b:Ops@B',
        'a-and-b:Sales@A',
        'a-and-b:Sales@B',
        'only-a:Sales@A',
      ]);
      expect(await announcementLabels()).toEqual(['Sales@B']);
      expect(await connectionLabels()).toEqual(['Sales@A', 'Sales@B']);

      await expect(
        tx.transaction((inner) =>
          inner.execute(sql`insert into audiences (org_id, name, space_id) values (${orgId}, 'sales', ${spaceA})`),
        ),
      ).rejects.toThrow();

      await tx.execute(sql.raw(downPart));
      expect(await audienceRows()).toEqual(['Legacy', 'Ops', 'Sales', 'Unused']);
      expect(await channelLabels()).toEqual(['a-and-b:Ops', 'a-and-b:Sales', 'only-a:Sales']);
      expect(await announcementLabels()).toEqual(['Sales']);
      expect(await connectionLabels()).toEqual(['Sales']);
      void unused;
      void spaceC;
      await tx.execute(sql.raw(up));
      throw new Error('rollback');
    });
  });
});
