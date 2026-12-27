import { and, eq, inArray } from 'drizzle-orm';
import { partnerCustomFields, partnerFieldDefinitions, partners, spaces, users } from '../db/index.js';
import type { Db } from '../db/client.js';
import { fillFields, type FieldSources } from './merge-fields.js';

const CHUNK = 5000;

export interface FillChannel {
  platform: string;
  name: string;
  partnerId: string | null;
}

interface FillAnnouncement {
  spaceId: string;
  createdBy: string | null;
  sendAt: Date | null;
  mergeFields: FieldSources;
}

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

function fieldsOf(byPartner: Map<string, Record<string, string>>, partnerId: string | null): Record<string, string> {
  return (partnerId ? byPartner.get(partnerId) : undefined) ?? {};
}

async function savedValues(db: Db, spaceId: string, partnerIds: string[]) {
  const defs = await db.query.partnerFieldDefinitions.findMany({ where: eq(partnerFieldDefinitions.spaceId, spaceId) });
  const slugById = new Map(defs.map((d) => [d.id, d.slug.toLowerCase()]));
  const names = new Map<string, string>();
  const byPartner = new Map<string, Record<string, string>>();
  for (const ids of chunks(partnerIds)) {
    const found = await db.query.partners.findMany({
      where: and(eq(partners.spaceId, spaceId), inArray(partners.id, ids)),
      columns: { id: true, name: true },
    });
    for (const p of found) names.set(p.id, p.name);
    if (slugById.size === 0) continue;
    const values = await db.query.partnerCustomFields.findMany({
      where: and(
        inArray(partnerCustomFields.partnerId, ids),
        inArray(partnerCustomFields.fieldDefId, [...slugById.keys()]),
      ),
    });
    for (const v of values) {
      const slug = slugById.get(v.fieldDefId);
      if (!slug || v.value == null) continue;
      byPartner.set(v.partnerId, { ...byPartner.get(v.partnerId), [slug]: v.value });
    }
  }
  return { spaceFields: new Set(slugById.values()), names, byPartner };
}

/**
 * Reads, once for the whole send, what is needed to fill each receiver's fields, and returns the function that fills one
 * message for one receiver: the receiver's partner values from this Space only, and the old built-in names.
 */
export async function loadFiller(
  db: Db,
  { announcement, orgName, channels }: { announcement: FillAnnouncement; orgName: string; channels: FillChannel[] },
): Promise<(text: string, channel: FillChannel) => string> {
  const partnerIds = [...new Set(channels.flatMap((c) => (c.partnerId ? [c.partnerId] : [])))];
  const { spaceFields, names, byPartner } = await savedValues(db, announcement.spaceId, partnerIds);
  const space = await db.query.spaces.findFirst({
    where: eq(spaces.id, announcement.spaceId),
    columns: { name: true },
  });
  const sender = announcement.createdBy
    ? await db.query.users.findFirst({
        where: eq(users.id, announcement.createdBy),
        columns: { name: true, email: true },
      })
    : null;
  const deadline = announcement.sendAt
    ? announcement.sendAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : '';
  const legacyBase = {
    org_name: orgName,
    sender_name: sender?.name ?? sender?.email ?? '',
    space_name: space?.name ?? '',
    deadline,
  };
  return (text, channel) => {
    const partnerName = channel.partnerId ? names.get(channel.partnerId) : undefined;
    return fillFields(text, {
      sources: announcement.mergeFields,
      receiver: { name: partnerName ?? channel.name, fields: fieldsOf(byPartner, channel.partnerId) },
      platform: channel.platform,
      legacy: { ...legacyBase, partner_name: partnerName ?? '' },
      spaceFields,
    });
  };
}
