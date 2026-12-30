import type { Db } from '../db/index.js';
import {
  eventsSince,
  findOrgPause,
  openAlerts,
  orgNames,
  pausedOrgs,
  sendsSince,
  setOrgPause,
} from '../repositories/admin/email-deliverability.js';
import { audited, type StaffActor } from './staff-settings.js';

const WINDOW_DAYS = 7;

const percent = (count: number, sends: number) => (sends > 0 ? Math.round((count / sends) * 10_000) / 100 : 0);

/** The overview lists at most this many organisations: those with an alert or a pause first, then the biggest senders. */
export const MAX_OVERVIEW_ORGANISATIONS = 200;

/** Sends, bounces and complaints over the last 7 days, with each organisation's pause and open alerts, for at most the cap above. */
export async function deliverabilityOverview(db: Db) {
  const since = new Date(
    `${new Date(Date.now() - WINDOW_DAYS * 24 * 3600 * 1000).toISOString().slice(0, 10)}T00:00:00Z`,
  );
  const [sends, events, alerts, paused] = await Promise.all([
    sendsSince(db, since.toISOString().slice(0, 10)),
    eventsSince(db, since),
    openAlerts(db),
    pausedOrgs(db),
  ]);
  const count = (orgId: string, type: string) => events.find((e) => e.orgId === orgId && e.type === type)?.n ?? 0;
  const ids = [...new Set([...sends.map((s) => s.orgId), ...alerts.map((a) => a.orgId), ...paused.map((p) => p.id)])];
  const names = new Map((await orgNames(db, ids)).map((o) => [o.id, o.name]));
  const rows = ids.map((orgId) => {
    const total = sends.find((s) => s.orgId === orgId)?.sends ?? 0;
    const pause = paused.find((p) => p.id === orgId);
    return {
      orgId,
      name: names.get(orgId) ?? orgId,
      sends: total,
      bounceRate: percent(count(orgId, 'hard'), total),
      complaintRate: percent(count(orgId, 'complaint'), total),
      pausedAt: pause?.pausedAt ?? null,
      pausedReason: pause?.reason ?? null,
      openAlerts: alerts
        .filter((a) => a.orgId === orgId)
        .map((a) => ({ level: a.level, kind: a.kind, rate: Number(a.rate) })),
    };
  });
  const worstFirst = rows.sort(
    (a, b) =>
      Number(b.openAlerts.length > 0 || b.pausedAt !== null) - Number(a.openAlerts.length > 0 || a.pausedAt !== null) ||
      b.sends - a.sends,
  );
  return {
    windowDays: WINDOW_DAYS,
    openAlertCount: alerts.length,
    organisationCount: rows.length,
    organisations: worstFirst.slice(0, MAX_OVERVIEW_ORGANISATIONS),
  };
}

/** Pauses or resumes one organisation's email by hand. Returns false when the organisation does not exist. */
export async function setEmailPause(
  db: Db,
  actor: StaffActor,
  input: { orgId: string; pause: boolean; reason: string },
): Promise<boolean> {
  const org = await findOrgPause(db, input.orgId);
  if (!org) return false;
  const paused = org.emailPausedAt !== null;
  const note = input.pause ? `Paused by staff: ${input.reason}` : null;
  await audited(
    db,
    {
      actor,
      action: input.pause ? 'email_pause.pause' : 'email_pause.resume',
      targetType: 'org',
      targetId: input.orgId,
      before: { paused, reason: org.emailPausedReason },
      after: { paused: input.pause, reason: note },
      reason: input.reason,
    },
    async (tx) => {
      await setOrgPause(tx, input.orgId, input.pause ? { at: new Date(), reason: note! } : null);
    },
  );
  return true;
}
