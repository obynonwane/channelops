import { eq, getTableName, inArray, is, or } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import * as schema from '../../db/schema.js';
import { orgs } from '../../db/schema.js';
import type { Db } from '../../db/index.js';
import { setRlsBypass } from '../rls-bypass.js';

// Staff query: erases an organisation and everything it owns. Only the approved-deletion route imports this file.

type OrgScopedTable = PgTable & { orgId: AnyPgColumn };

/** The organisation row is deleted last; the approval entry that asked for the deletion stays as the record of it. */
const KEEP = new Set(['orgs', 'admin_approval_queue']);

const scoped: OrgScopedTable[] = (Object.values(schema) as unknown[]).filter(
  (t): boolean => is(t as object, PgTable) && !KEEP.has(getTableName(t as PgTable)) && 'orgId' in (t as object),
) as OrgScopedTable[];

const allTables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t as object, PgTable));

const scopedNames = new Set(scoped.map((t) => getTableName(t)));

/** Foreign keys of a table without an `orgId` that point at an organisation-scoped table and do not cascade. */
function blockingKeys(table: PgTable) {
  return getTableConfig(table)
    .foreignKeys.map((fk) => fk.reference())
    .filter((ref, i) => {
      const onDelete = getTableConfig(table).foreignKeys[i]!.onDelete;
      return scopedNames.has(getTableName(ref.foreignTable)) && onDelete !== 'cascade';
    });
}

/** Tables with no `orgId` whose rows block a parent's delete: they are removed through the parent's rows. */
const derived = allTables.filter(
  (t) => !scopedNames.has(getTableName(t)) && !KEEP.has(getTableName(t)) && blockingKeys(t).length > 0,
);

type Step = { table: PgTable; where: (orgId: string, db: Db) => SQL | undefined };

const steps = new Map<string, Step>();
for (const t of scoped) steps.set(getTableName(t), { table: t, where: (orgId) => eq(t.orgId, orgId) });
for (const t of derived) {
  const refs = blockingKeys(t);
  steps.set(getTableName(t), {
    table: t,
    where: (orgId, db) =>
      or(
        ...refs.map((ref) =>
          inArray(
            ref.columns[0]!,
            db
              .select({ v: ref.foreignColumns[0]! })
              .from(ref.foreignTable)
              .where(eq((ref.foreignTable as unknown as OrgScopedTable).orgId, orgId)),
          ),
        ),
      ),
  });
}

/** Steps ordered so that a table is deleted before any table it references (children first). */
function childrenFirst(): Step[] {
  const referencedBy = new Map<string, string[]>();
  for (const [name, { table }] of steps) {
    for (const fk of getTableConfig(table).foreignKeys) {
      const parent = getTableName(fk.reference().foreignTable);
      if (parent !== name && steps.has(parent)) referencedBy.set(parent, [...(referencedBy.get(parent) ?? []), name]);
    }
  }
  const ordered: Step[] = [];
  const done = new Set<string>();
  const visit = (name: string) => {
    if (done.has(name)) return;
    done.add(name);
    for (const child of referencedBy.get(name) ?? []) visit(child);
    ordered.push(steps.get(name)!);
  };
  for (const name of steps.keys()) visit(name);
  return ordered;
}

const deleteOrder = childrenFirst();

/**
 * Deletes the organisation's rows from every table that has an `orgId`, and from the tables that block them without one,
 * children before the tables they reference; then the organisation. Rows that cascade (variants, most join tables) go
 * with their parent. All or nothing: if a foreign key still refuses a delete, the transaction rolls back and the error
 * is thrown.
 */
export async function purgeOrgAndAllData(db: Db, orgId: string) {
  await db.transaction(async (tx) => {
    await setRlsBypass(tx as unknown as Db, true);
    for (const step of deleteOrder) {
      await tx.delete(step.table).where(step.where(orgId, tx as unknown as Db));
    }
    await tx.delete(orgs).where(eq(orgs.id, orgId));
  });
}
