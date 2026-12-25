import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0119_webhook_spaces.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Row = Record<string, string | null>;
type Tx = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
const rows = async (tx: Tx, q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as Row[];

const idOf = async (tx: Tx, q: ReturnType<typeof sql>) => (await rows(tx, q))[0]?.id ?? '';

describe('0119 webhooks belong to a Space', () => {
  it('copies each webhook into every Space, keeps its history with the oldest Space, and the DOWN folds the copies back', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx.execute(sql.raw(downPart));
        const stamp = Date.now();
        const orgId = await idOf(
          tx,
          sql`insert into orgs (name, slug) values ('mig-wh', ${`mig-wh-${stamp}`}) returning id`,
        );
        const userId = await idOf(
          tx,
          sql`insert into users (org_id, email, name) values (${orgId}, ${`mig-wh-${stamp}@mig.test`}, 'Mig') returning id`,
        );
        const firstId = await idOf(
          tx,
          sql`insert into spaces (org_id, name, created_by, created_at) values (${orgId}, 'First', ${userId}, now() - interval '2 days') returning id`,
        );
        const secondId = await idOf(
          tx,
          sql`insert into spaces (org_id, name, created_by, created_at) values (${orgId}, 'Second', ${userId}, now() - interval '1 day') returning id`,
        );
        const hookId = await idOf(
          tx,
          sql`insert into outbound_webhooks (org_id, name, url, events, secret) values (${orgId}, 'Hook', 'https://example.com/h', array['announcement.sent'], 'sec') returning id`,
        );
        await tx.execute(
          sql`insert into outbound_webhook_deliveries (webhook_id, org_id, event_type, payload) values (${hookId}, ${orgId}, 'announcement.sent', '{}'::jsonb)`,
        );

        await tx.execute(sql.raw(up));

        const copies = await rows(
          tx,
          sql`select space_id, name, url, secret, events::text as events from outbound_webhooks where org_id = ${orgId} order by space_id`,
        );
        expect(copies).toHaveLength(2);
        expect(copies.map((c) => c['space_id']).sort()).toEqual([firstId, secondId].sort());
        for (const c of copies) {
          expect(c).toMatchObject({ name: 'Hook', url: 'https://example.com/h', secret: 'sec' });
          expect(c['events']).toBe('{announcement.sent}');
        }
        const history = await rows(
          tx,
          sql`select h.space_id from outbound_webhook_deliveries d join outbound_webhooks h on h.id = d.webhook_id where d.org_id = ${orgId}`,
        );
        expect(history).toEqual([{ space_id: firstId }]);

        await tx.execute(sql.raw(downPart));
        const folded = await rows(tx, sql`select name from outbound_webhooks where org_id = ${orgId}`);
        expect(folded).toEqual([{ name: 'Hook' }]);
        const column = await rows(
          tx,
          sql`select column_name from information_schema.columns where table_name = 'outbound_webhooks' and column_name = 'space_id'`,
        );
        expect(column).toHaveLength(0);
        await tx.execute(sql.raw(up));
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
