import { and, eq } from 'drizzle-orm';
import { endpointMonitorPartnerMappings, endpointMonitors, partners } from '../db/index.js';
import type { Db } from '../db/index.js';

export type MonitorMappingValues = {
  arrayPath: string;
  idField: string;
  fieldValue: string;
  partnerId: string;
};

export async function getEndpointMonitor(db: Db, orgId: string, id: string) {
  return db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
}

/** The caller has checked the monitor's organisation; mappings have no organisation column of their own. */
export async function listMonitorMappings(db: Db, orgId: string, monitorId: string) {
  const rows = await db
    .select({ mapping: endpointMonitorPartnerMappings, partnerName: partners.name })
    .from(endpointMonitorPartnerMappings)
    .innerJoin(partners, eq(partners.id, endpointMonitorPartnerMappings.partnerId))
    .where(and(eq(endpointMonitorPartnerMappings.monitorId, monitorId), eq(partners.orgId, orgId)));
  return rows.map((r) => ({ ...r.mapping, partnerName: r.partnerName }));
}

export async function upsertMonitorMapping(db: Db, monitorId: string, values: MonitorMappingValues) {
  const [mapping] = await db
    .insert(endpointMonitorPartnerMappings)
    .values({ monitorId, ...values })
    .onConflictDoUpdate({
      target: [
        endpointMonitorPartnerMappings.monitorId,
        endpointMonitorPartnerMappings.arrayPath,
        endpointMonitorPartnerMappings.idField,
        endpointMonitorPartnerMappings.fieldValue,
      ],
      set: { partnerId: values.partnerId },
    })
    .returning();
  return mapping;
}

export async function updateMonitorMapping(
  db: Db,
  monitorId: string,
  id: string,
  changes: { [K in keyof MonitorMappingValues]?: MonitorMappingValues[K] | undefined },
) {
  const [updated] = await db
    .update(endpointMonitorPartnerMappings)
    .set(changes)
    .where(and(eq(endpointMonitorPartnerMappings.id, id), eq(endpointMonitorPartnerMappings.monitorId, monitorId)))
    .returning();
  return updated;
}

/** Returns whether a mapping was deleted. */
export async function deleteMonitorMapping(db: Db, monitorId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(endpointMonitorPartnerMappings)
    .where(and(eq(endpointMonitorPartnerMappings.id, id), eq(endpointMonitorPartnerMappings.monitorId, monitorId)))
    .returning({ id: endpointMonitorPartnerMappings.id });
  return deleted.length > 0;
}
