import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';

const file = readFileSync(new URL('../../migrations/0125_email_domain_provider.sql', import.meta.url), 'utf8');
const [upPart = '', downPart = ''] = file.split('-- DOWN');
const up = upPart.replace('-- UP', '');

type Row = Record<string, string | null>;
type Tx = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
const rows = async (tx: Tx, q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as Row[];

describe('0125 an email domain records which provider holds it', () => {
  it('gives existing domains provider resend and copies the provider id, and the DOWN drops the columns', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx.execute(sql.raw(downPart));
        const stamp = Date.now();
        const org = (
          await rows(tx, sql`insert into orgs (name, slug) values ('mig-ed', ${`mig-ed-${stamp}`}) returning id`)
        )[0]!['id'];
        await tx.execute(
          sql`insert into org_email_domains (org_id, domain, resend_domain_id, status) values (${org}, 'a.example', 'rd_1', 'verified'), (${org}, 'b.example', null, 'pending')`,
        );

        await tx.execute(sql.raw(up));

        const migrated = await rows(
          tx,
          sql`select domain, provider, provider_domain_id from org_email_domains where org_id = ${org} order by domain`,
        );
        expect(migrated).toEqual([
          { domain: 'a.example', provider: 'resend', provider_domain_id: 'rd_1' },
          { domain: 'b.example', provider: 'resend', provider_domain_id: null },
        ]);

        await tx.execute(sql.raw(downPart));
        const columns = await rows(
          tx,
          sql`select column_name from information_schema.columns where table_name = 'org_email_domains' and column_name in ('provider', 'provider_domain_id')`,
        );
        expect(columns).toHaveLength(0);
        await tx.execute(sql.raw(up));
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
