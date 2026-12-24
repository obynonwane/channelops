import { eq } from 'drizzle-orm';
import { orgs } from '../db/index.js';
import { getConnectionBranding, type ConnectionLook } from '../repositories/connection-brandings.js';
import type { DbOrTx } from '../db/index.js';

export type Look = { displayName: string | null; description: string | null; logoUrl: string | null };

const pick = (...values: Array<string | null | undefined>) => values.find((v) => v != null && v.trim() !== '') ?? null;

/** The Space's look, else the bot or app's, else the organisation's (ADR 0033). */
export function mergeLooks(
  space: Partial<ConnectionLook> | undefined,
  connection: Partial<ConnectionLook> | undefined,
  org: { displayName: string | null; logoUrl: string | null },
): Look {
  return {
    displayName: pick(space?.displayName, connection?.displayName, org.displayName),
    description: pick(space?.description, connection?.description),
    logoUrl: pick(space?.logoUrl, connection?.logoUrl, org.logoUrl),
  };
}

export async function lookFor(db: DbOrTx, orgId: string, connectionId: string, spaceId: string | null): Promise<Look> {
  const [space, connection, org] = await Promise.all([
    spaceId ? getConnectionBranding(db, orgId, connectionId, spaceId) : undefined,
    getConnectionBranding(db, orgId, connectionId, null),
    db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { displayName: true, logoUrl: true } }),
  ]);
  return mergeLooks(space, connection, { displayName: org?.displayName ?? null, logoUrl: org?.logoUrl ?? null });
}

/** A bot or app with no audience limit sends to everyone; a limited one only to channels sharing one of its audiences. */
export function connectionAllowedFor(limitIds: string[], channelAudienceIds: string[]): boolean {
  return limitIds.length === 0 || channelAudienceIds.some((id) => limitIds.includes(id));
}
