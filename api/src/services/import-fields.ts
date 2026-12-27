import type { Db } from '../db/index.js';
import { readFieldDefinitions } from '../repositories/merge-fields.js';
import type { FieldDefinitionRef } from '../repositories/merge-fields.js';
import { upsertPartnerCustomField } from '../repositories/personalization.js';

export type ImportFields = {
  columns: { index: number; definitionId: string }[];
  unusedColumns: string[];
};

/** Which CSV columns (other than the ones the import itself reads) match a saved field of the Space, ignoring case. */
export async function matchImportColumns(
  db: Db,
  scope: { orgId: string; spaceId: string },
  headers: string[],
  known: string[],
): Promise<ImportFields> {
  const definitions = await readFieldDefinitions(db, scope);
  return matchColumns(definitions, headers, known);
}

export function matchColumns(definitions: FieldDefinitionRef[], headers: string[], known: string[]): ImportFields {
  const bySlug = new Map(definitions.map((d) => [d.slug.toLowerCase(), d.id]));
  const columns: ImportFields['columns'] = [];
  const unusedColumns: string[] = [];
  headers.forEach((header, index) => {
    const name = header.trim().toLowerCase();
    if (!name || known.includes(name)) return;
    const definitionId = bySlug.get(name);
    if (definitionId) columns.push({ index, definitionId });
    else unusedColumns.push(header);
  });
  return { columns, unusedColumns };
}

/** Saves each non-empty cell of a matched column as that partner's value for the field. A partner that already existed is left alone. */
export async function saveRowFields(
  db: Db,
  partnerId: string | undefined,
  row: string[],
  fields: ImportFields,
): Promise<void> {
  if (!partnerId) return;
  for (const { index, definitionId } of fields.columns) {
    const value = (row[index] ?? '').trim();
    if (value) await upsertPartnerCustomField(db, partnerId, definitionId, value);
  }
}
