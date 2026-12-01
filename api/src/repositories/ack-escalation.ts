import { and, eq } from 'drizzle-orm';
import { ackEscalationConfigs, ackEscalationContacts, announcementAcks } from '../db/index.js';
import type { Db } from '../db/index.js';

export type EscalationConfigValues = {
  delayHours: number;
  createTicket: boolean;
  ticketProvider: 'linear' | 'jira' | null;
  ticketProject: string | null;
  emailSubject: string | null;
  emailBody: string | null;
};

export async function getEscalationConfig(db: Db, orgId: string, announcementId: string) {
  return db.query.ackEscalationConfigs.findFirst({
    where: and(eq(ackEscalationConfigs.announcementId, announcementId), eq(ackEscalationConfigs.orgId, orgId)),
    with: { contacts: true },
  });
}

/** The caller has checked the config's organisation. */
export async function listEscalationEvents(db: Db, configId: string) {
  return db.query.ackEscalationEvents.findMany({
    where: (e, { eq: equals }) => equals(e.configId, configId),
    with: { partner: { columns: { id: true, name: true } } },
    orderBy: (e, { desc }) => [desc(e.escalatedAt)],
  });
}

export async function upsertEscalationConfig(
  db: Db,
  orgId: string,
  announcementId: string,
  values: EscalationConfigValues,
) {
  const [config] = await db
    .insert(ackEscalationConfigs)
    .values({ announcementId, orgId, ...values })
    .onConflictDoUpdate({ target: ackEscalationConfigs.announcementId, set: values })
    .returning();
  return config;
}

/** Replaces the config's contacts and returns the new list. The caller has checked the config's organisation. */
export async function replaceEscalationContacts(db: Db, configId: string, contacts: { name: string; email: string }[]) {
  await db.delete(ackEscalationContacts).where(eq(ackEscalationContacts.configId, configId));
  if (contacts.length > 0) {
    await db.insert(ackEscalationContacts).values(contacts.map((contact) => ({ configId, ...contact })));
  }
  return db.query.ackEscalationContacts.findMany({ where: eq(ackEscalationContacts.configId, configId) });
}

export async function deleteEscalationConfig(db: Db, orgId: string, announcementId: string) {
  await db
    .delete(ackEscalationConfigs)
    .where(and(eq(ackEscalationConfigs.announcementId, announcementId), eq(ackEscalationConfigs.orgId, orgId)));
}

/** Confirmations for an announcement with each partner's name. The caller has checked the announcement's organisation. */
export async function listAcksWithPartner(db: Db, announcementId: string) {
  return db.query.announcementAcks.findMany({
    where: eq(announcementAcks.announcementId, announcementId),
    with: { partner: { columns: { id: true, name: true } } },
    orderBy: (a, { asc }) => [asc(a.createdAt)],
  });
}
