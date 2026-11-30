import { eq } from 'drizzle-orm';
import { orgs } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getEmergencyStop(db: Db, orgId: string) {
  return db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { emergencyStopActive: true, emergencyStopAt: true },
  });
}

export async function activateEmergencyStop(db: Db, orgId: string) {
  await db.update(orgs).set({ emergencyStopActive: true, emergencyStopAt: new Date() }).where(eq(orgs.id, orgId));
}

export async function deactivateEmergencyStop(db: Db, orgId: string) {
  await db.update(orgs).set({ emergencyStopActive: false }).where(eq(orgs.id, orgId));
}
