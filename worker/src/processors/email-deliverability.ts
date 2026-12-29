import { and, eq, gte, inArray, isNull, like, sql } from 'drizzle-orm';
import {
  createDb,
  emailBounces,
  emailDailySends,
  emailDeliverabilityAlerts,
  orgs,
  systemSettings,
} from '../db/index.js';
import {
  levelFor,
  ratePercent,
  rankOf,
  thresholdsFrom,
  type AlertKind,
  type AlertLevel,
  type Thresholds,
} from '../lib/email-deliverability.js';
import { sendEmail } from '../services/mailer.js';

type Db = ReturnType<typeof createDb>;
type Q = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

const WINDOW_DAYS = 7;
const KINDS: AlertKind[] = ['bounce', 'complaint'];
const BOUNCE_TYPE: Record<AlertKind, string> = { bounce: 'hard', complaint: 'complaint' };

type Found = { orgId: string; level: AlertLevel | null; kind: AlertKind; rate: number; sends: number };
type Raised = Found & { level: AlertLevel };

async function readThresholds(db: Db): Promise<Thresholds> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(like(systemSettings.key, 'email_alert_%'));
  return thresholdsFrom(new Map(rows.map((r) => [r.key, r.value])));
}

async function sendsByOrg(db: Db, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ orgId: emailDailySends.orgId, n: sql<number>`sum(${emailDailySends.sent})::int` })
    .from(emailDailySends)
    .where(gte(emailDailySends.day, since.toISOString().slice(0, 10)))
    .groupBy(emailDailySends.orgId);
  return new Map(rows.map((r) => [r.orgId, Number(r.n)]));
}

async function eventsByOrg(db: Db, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ orgId: emailBounces.orgId, type: emailBounces.bounceType, n: sql<number>`count(*)::int` })
    .from(emailBounces)
    .where(and(gte(emailBounces.createdAt, since), inArray(emailBounces.bounceType, Object.values(BOUNCE_TYPE))))
    .groupBy(emailBounces.orgId, emailBounces.bounceType);
  return new Map(rows.map((r) => [`${r.orgId}:${r.type}`, Number(r.n)]));
}

async function openAlerts(db: Q, orgId: string, kind: AlertKind) {
  return db
    .select({ id: emailDeliverabilityAlerts.id, level: emailDeliverabilityAlerts.level })
    .from(emailDeliverabilityAlerts)
    .where(
      and(
        eq(emailDeliverabilityAlerts.orgId, orgId),
        eq(emailDeliverabilityAlerts.kind, kind),
        isNull(emailDeliverabilityAlerts.resolvedAt),
      ),
    );
}

async function settleAlerts(db: Q, found: Found, since: Date): Promise<boolean> {
  const open = await openAlerts(db, found.orgId, found.kind);
  const stale = open.filter((a) => rankOf(a.level as AlertLevel) !== rankOf(found.level)).map((a) => a.id);
  if (stale.length > 0) {
    await db
      .update(emailDeliverabilityAlerts)
      .set({ resolvedAt: new Date() })
      .where(inArray(emailDeliverabilityAlerts.id, stale));
  }
  if (!found.level || open.some((a) => a.level === found.level)) return false;
  await db.insert(emailDeliverabilityAlerts).values({
    orgId: found.orgId,
    level: found.level,
    kind: found.kind,
    rate: String(found.rate),
    sends: found.sends,
    windowStart: since,
  });
  return true;
}

async function pauseOrg(db: Q, found: Found): Promise<void> {
  const reason = `Paused automatically: ${found.rate.toFixed(2)}% of the last ${found.sends} emails ${
    found.kind === 'bounce' ? 'bounced' : 'were reported as spam'
  }.`;
  await db
    .update(orgs)
    .set({ emailPausedAt: new Date(), emailPausedReason: reason })
    .where(and(eq(orgs.id, found.orgId), isNull(orgs.emailPausedAt)));
}

async function tellStaff(db: Db, recipients: string[], raised: Raised[]): Promise<void> {
  if (recipients.length === 0 || raised.length === 0) return;
  const names = new Map(
    (
      await db
        .select({ id: orgs.id, name: orgs.name })
        .from(orgs)
        .where(inArray(orgs.id, [...new Set(raised.map((r) => r.orgId))]))
    ).map((o) => [o.id, o.name]),
  );
  const lines = raised.map(
    (r) =>
      `${names.get(r.orgId) ?? r.orgId}: ${r.rate.toFixed(2)}% of ${r.sends} emails ${r.kind === 'bounce' ? 'bounced' : 'were reported as spam'} in ${WINDOW_DAYS} days (${r.level === 'pause' ? 'at the pause level' : 'at the warning level'}).`,
  );
  await sendEmail({
    to: recipients,
    subject: `Email deliverability: ${raised.length} new alert${raised.length === 1 ? '' : 's'}`,
    text: `${lines.join('\n')}\n\nSee the Email deliverability page in the admin app.`,
    plain: true,
  }).catch((err) => console.error('[email-deliverability] could not email staff:', err));
}

/** Judges each organisation's bounce and complaint rates over the last 7 days, raises and clears alerts, and pauses at the pause level. */
export async function processEmailDeliverability(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const t = await readThresholds(db);
  const since = new Date(
    `${new Date(Date.now() - WINDOW_DAYS * 24 * 3600 * 1000).toISOString().slice(0, 10)}T00:00:00Z`,
  );
  const [sends, events] = await Promise.all([sendsByOrg(db, since), eventsByOrg(db, since)]);
  const raised: Raised[] = [];
  const open = await db
    .selectDistinct({ orgId: emailDeliverabilityAlerts.orgId })
    .from(emailDeliverabilityAlerts)
    .where(isNull(emailDeliverabilityAlerts.resolvedAt));
  const orgIds = new Set([...sends.keys(), ...open.map((o) => o.orgId)]);
  for (const orgId of orgIds) {
    for (const kind of KINDS) {
      const total = sends.get(orgId) ?? 0;
      const rate = ratePercent(events.get(`${orgId}:${BOUNCE_TYPE[kind]}`) ?? 0, total);
      const found: Found = { orgId, kind, rate, sends: total, level: levelFor(kind, rate, total, t) };
      const isNew = await db.transaction(async (tx) => {
        const created = await settleAlerts(tx, found, since);
        if (created && found.level === 'pause' && t.autoPause) await pauseOrg(tx, found);
        return created;
      });
      if (isNew) raised.push(found as Raised);
    }
  }
  await tellStaff(db, t.recipients, raised);
}
