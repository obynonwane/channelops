import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { partnerCustomFields, partnerFieldDefinitions, partners, spaces } from '../db/index.js';

const CHUNK = 5000;

export type FieldDefinitionRef = { id: string; slug: string };

/** The saved fields of one Space, for an organisation. */
export async function readFieldDefinitions(
  db: Db,
  scope: { orgId: string; spaceId: string },
): Promise<FieldDefinitionRef[]> {
  return db
    .select({ id: partnerFieldDefinitions.id, slug: partnerFieldDefinitions.slug })
    .from(partnerFieldDefinitions)
    .innerJoin(spaces, eq(spaces.id, partnerFieldDefinitions.spaceId))
    .where(and(eq(partnerFieldDefinitions.spaceId, scope.spaceId), eq(spaces.orgId, scope.orgId)));
}

/** Each partner's name and saved field values (by lower case field name) in one Space. Another Space's partners are never read. */
export async function readReceiverValues(
  db: Db,
  scope: { orgId: string; spaceId: string; partnerIds: string[]; definitions: FieldDefinitionRef[] },
) {
  const slugById = new Map(scope.definitions.map((d) => [d.id, d.slug.toLowerCase()]));
  const names = new Map<string, string>();
  const byPartner = new Map<string, Record<string, string>>();
  for (let i = 0; i < scope.partnerIds.length; i += CHUNK) {
    const ids = scope.partnerIds.slice(i, i + CHUNK);
    const inSpace = and(
      eq(partners.orgId, scope.orgId),
      eq(partners.spaceId, scope.spaceId),
      inArray(partners.id, ids),
    );
    for (const p of await db.select({ id: partners.id, name: partners.name }).from(partners).where(inSpace)) {
      names.set(p.id, p.name);
    }
    if (slugById.size === 0) continue;
    const values = await db
      .select({
        partnerId: partnerCustomFields.partnerId,
        fieldDefId: partnerCustomFields.fieldDefId,
        value: partnerCustomFields.value,
      })
      .from(partnerCustomFields)
      .innerJoin(partners, eq(partners.id, partnerCustomFields.partnerId))
      .where(and(inSpace, inArray(partnerCustomFields.fieldDefId, [...slugById.keys()])));
    for (const v of values) {
      const slug = slugById.get(v.fieldDefId);
      if (slug && v.value != null) byPartner.set(v.partnerId, { ...byPartner.get(v.partnerId), [slug]: v.value });
    }
  }
  return { names, byPartner };
}
