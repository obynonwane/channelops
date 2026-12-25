import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0120_monitor_spaces.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Tx = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
type Row = Record<string, string | null>;
const rows = async (tx: Tx, q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as Row[];
const idOf = async (tx: Tx, q: ReturnType<typeof sql>) => (await rows(tx, q))[0]?.id ?? '';

describe('0120 endpoint monitors belong to a Space', () => {
  it('places each monitor, drops what points outside its Space and says so, and the DOWN removes the columns', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx.execute(sql.raw(downPart));
        const stamp = Date.now();
        const orgId = await idOf(
          tx,
          sql`insert into orgs (name, slug) values ('mig-mon', ${`mig-mon-${stamp}`}) returning id`,
        );
        const userId = await idOf(
          tx,
          sql`insert into users (org_id, email, name) values (${orgId}, ${`mig-mon-${stamp}@mig.test`}, 'Mig') returning id`,
        );
        const first = await idOf(
          tx,
          sql`insert into spaces (org_id, name, created_by, created_at) values (${orgId}, 'First', ${userId}, now() - interval '2 days') returning id`,
        );
        const second = await idOf(
          tx,
          sql`insert into spaces (org_id, name, created_by, created_at) values (${orgId}, 'Second', ${userId}, now() - interval '1 day') returning id`,
        );
        const partnerFirst = await idOf(
          tx,
          sql`insert into partners (org_id, space_id, name) values (${orgId}, ${first}, 'P1') returning id`,
        );
        const partnerSecond = await idOf(
          tx,
          sql`insert into partners (org_id, space_id, name) values (${orgId}, ${second}, 'P2') returning id`,
        );
        const connId = await idOf(
          tx,
          sql`insert into platform_connections (org_id, platform, name, meta) values (${orgId}, 'slack', 'Ws', '{}'::jsonb) returning id`,
        );
        const chanIn = await idOf(
          tx,
          sql`insert into channels (org_id, platform_connection_id, platform, external_id, name) values (${orgId}, ${connId}, 'slack', 'in', 'in') returning id`,
        );
        const chanOut = await idOf(
          tx,
          sql`insert into channels (org_id, platform_connection_id, platform, external_id, name) values (${orgId}, ${connId}, 'slack', 'out', 'out') returning id`,
        );
        await tx.execute(
          sql`insert into channel_space_assignments (channel_id, space_id, assigned_by) values (${chanIn}, ${second}, ${userId}), (${chanOut}, ${first}, ${userId})`,
        );
        const withPartner = await idOf(
          tx,
          sql`insert into endpoint_monitors (org_id, name, url, partner_id, alert_channel_ids) values (${orgId}, 'With partner', 'https://e.test/a', ${partnerSecond}, ${JSON.stringify([chanIn, chanOut])}::jsonb) returning id`,
        );
        const without = await idOf(
          tx,
          sql`insert into endpoint_monitors (org_id, name, url) values (${orgId}, 'Without', 'https://e.test/b') returning id`,
        );
        await tx.execute(
          sql`insert into endpoint_monitor_partner_mappings (monitor_id, array_path, id_field, field_value, partner_id) values (${withPartner}, 'a', 'id', '1', ${partnerSecond}), (${withPartner}, 'a', 'id', '2', ${partnerFirst})`,
        );
        const rule = await idOf(
          tx,
          sql`insert into endpoint_monitor_rules (monitor_id, org_id, name) values (${withPartner}, ${orgId}, 'R') returning id`,
        );
        await tx.execute(
          sql`insert into endpoint_monitor_rule_destinations (rule_id, type, config) values (${rule}, 'announce_partner', ${JSON.stringify({ partnerId: partnerFirst })}::jsonb), (${rule}, 'announce_partner', ${JSON.stringify({ partnerId: partnerSecond })}::jsonb)`,
        );

        await tx.execute(sql.raw(up));

        const monitors = (
          await rows(tx, sql`select name, space_id, attention_note from endpoint_monitors where org_id = ${orgId}`)
        ).sort((a, b) => (a['name'] === 'With partner' ? -1 : b['name'] === 'With partner' ? 1 : 0));
        expect(monitors.map((m) => [m['name'], m['space_id']])).toEqual([
          ['With partner', second],
          ['Without', first],
        ]);
        expect(monitors[0]?.['attention_note']).toMatch(/1 partner mapping/);
        expect(monitors[0]?.['attention_note']).toMatch(/1 rule destination/);
        expect(monitors[0]?.['attention_note']).toMatch(/alert channels/);
        expect(monitors[1]?.['attention_note']).toBeNull();
        const alerts = await rows(
          tx,
          sql`select alert_channel_ids::text as ids from endpoint_monitors where id = ${withPartner}`,
        );
        expect(alerts).toEqual([{ ids: JSON.stringify([chanIn]) }]);
        expect(without).not.toBe('');

        const kept = await rows(
          tx,
          sql`select field_value from endpoint_monitor_partner_mappings where monitor_id = ${withPartner}`,
        );
        expect(kept).toEqual([{ field_value: '1' }]);
        const ruleSpace = await rows(tx, sql`select space_id from endpoint_monitor_rules where id = ${rule}`);
        expect(ruleSpace).toEqual([{ space_id: second }]);
        const dests = await rows(
          tx,
          sql`select config->>'partnerId' as p from endpoint_monitor_rule_destinations where rule_id = ${rule}`,
        );
        expect(dests).toEqual([{ p: partnerSecond }]);

        await tx.execute(sql.raw(downPart));
        const columns = await rows(
          tx,
          sql`select column_name from information_schema.columns where table_name = 'endpoint_monitors' and column_name in ('space_id', 'attention_note')`,
        );
        expect(columns).toHaveLength(0);
        await tx.execute(sql.raw(up));
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
