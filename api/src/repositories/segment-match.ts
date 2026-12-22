import { and, asc, eq, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { partners } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { PageCursor } from '../lib/paging.js';
import type { SegmentRule } from './personalization.js';

type RuleColumns = { name: AnyColumn; timezone: AnyColumn; meta: AnyColumn };

/** A partner's value for a rule's field as text, the way the rule reads it: lists join with commas, objects read as [object Object]. */
function fieldText(row: RuleColumns, field: string): SQL {
  if (field === 'name') return sql`${row.name}`;
  if (field === 'timezone') return sql`coalesce(${row.timezone}, '')`;
  const value = sql`(${row.meta} -> ${field}::text)`;
  return sql`case jsonb_typeof(${value})
    when 'array' then coalesce((select string_agg(coalesce(item, ''), ',' order by position) from jsonb_array_elements_text(${value}) with ordinality as items(item, position)), '')
    when 'object' then '[object Object]'
    when 'null' then ''
    else coalesce(${row.meta} ->> ${field}::text, '')
  end`;
}

function ruleCondition(row: RuleColumns, rule: SegmentRule): SQL | undefined {
  const have = sql`lower(${fieldText(row, rule.field)})`;
  const want = sql`lower(${rule.value ?? ''}::text)`;
  switch (rule.op) {
    case 'is':
      return sql`${have} = ${want}`;
    case 'is_not':
      return sql`${have} <> ${want}`;
    case 'contains':
      return sql`strpos(${have}, ${want}) > 0 or ${want} = ''`;
    case 'starts_with':
      return sql`starts_with(${have}, ${want})`;
    case 'is_set':
      return sql`length(${have}) > 0`;
    case 'is_not_set':
      return sql`length(${have}) = 0`;
    default:
      return undefined;
  }
}

const sortName = sql<string>`lower(${partners.name})`;

/** One keyset page of the partners of an organisation that satisfy every rule (all of them when there are none). The total is counted on the first page only. */
export async function listSegmentMatchesPage(
  db: Db,
  orgId: string,
  rules: SegmentRule[],
  page: { limit: number; after?: PageCursor | undefined },
) {
  const conditions = rules.map((rule) => ruleCondition(partners, rule)).filter((c): c is SQL => c !== undefined);
  const where = and(eq(partners.orgId, orgId), ...conditions.map((c) => sql`(${c})`));
  const after = page.after ? sql`(${sortName}, ${partners.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({ id: partners.id, sortKey: sortName })
      .from(partners)
      .where(and(where, after))
      .orderBy(asc(sortName), asc(partners.id))
      .limit(page.limit + 1),
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(partners)
          .where(where),
  ]);
  return { rows, total: totals?.[0]?.n };
}
