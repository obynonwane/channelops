import { and, eq, lt, sql } from 'drizzle-orm';
import { createDb, deliveryLog, emailDailySends } from '../db/index.js';
import { getSystemSetting } from '../db/lib/system-settings.js';

type Db = ReturnType<typeof createDb>;

export const EMAIL_LIMIT_NOTE =
  'Held: this sending domain reached its daily email limit. It will go out automatically tomorrow.';

const DEFAULTS = { start: 200, growth: 2, max: 50_000 };
const MAX_DOUBLINGS = 60;

const today = () => new Date().toISOString().slice(0, 10);
const domainOf = (fromEmail: string) => (fromEmail.split('@')[1] ?? fromEmail).trim().toLowerCase();

async function numberSetting(key: string, fallback: number): Promise<number> {
  const n = Number(await getSystemSetting(key));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Days before today on which this domain sent mail for this organisation. */
async function earlierSendingDays(db: Db, orgId: string, domain: string): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(emailDailySends)
    .where(and(eq(emailDailySends.orgId, orgId), eq(emailDailySends.domain, domain), lt(emailDailySends.day, today())));
  return Number(rows[0]?.n ?? 0);
}

/** The emails a sending domain may send today: staff's number for the organisation, or the start number grown for each earlier day it sent. */
export async function dailyLimit(db: Db, orgId: string, domain: string): Promise<number> {
  const own = Number(await getSystemSetting(`email_limit_org_${orgId}`));
  if (Number.isFinite(own) && own > 0) return Math.floor(own);
  const [start, growth, max] = await Promise.all([
    numberSetting('email_limit_start_per_day', DEFAULTS.start),
    numberSetting('email_limit_growth_factor', DEFAULTS.growth),
    numberSetting('email_limit_max_per_day', DEFAULTS.max),
  ]);
  const days = Math.min(await earlierSendingDays(db, orgId, domain), MAX_DOUBLINGS);
  return Math.max(1, Math.min(max, Math.floor(start * growth ** days)));
}

/** One conditional update takes a place under today's limit, so workers running at once cannot pass it. */
async function claim(db: Db, orgId: string, domain: string, limit: number): Promise<boolean> {
  const rows = await db
    .insert(emailDailySends)
    .values({ orgId, domain, day: today(), sent: 1 })
    .onConflictDoUpdate({
      target: [emailDailySends.orgId, emailDailySends.domain, emailDailySends.day],
      set: { sent: sql`${emailDailySends.sent} + 1` },
      setWhere: sql`${emailDailySends.sent} < ${limit}`,
    })
    .returning({ sent: emailDailySends.sent });
  return rows.length > 0;
}

async function release(db: Db, orgId: string, domain: string): Promise<void> {
  await db
    .update(emailDailySends)
    .set({ sent: sql`greatest(${emailDailySends.sent} - 1, 0)` })
    .where(and(eq(emailDailySends.orgId, orgId), eq(emailDailySends.domain, domain), eq(emailDailySends.day, today())));
}

export async function holdForEmailLimit(db: Db, where: { announcementId: string; channelId: string }): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'held', error: EMAIL_LIMIT_NOTE })
    .where(and(eq(deliveryLog.announcementId, where.announcementId), eq(deliveryLog.channelId, where.channelId)));
}

export class EmailLimitReached extends Error {
  constructor() {
    super(EMAIL_LIMIT_NOTE);
  }
}

/**
 * Runs an email send under the sending domain's daily limit. Over the limit the send does not run and the error tells the
 * caller to hold the delivery; a send that throws gives its place back. A test send is never limited.
 */
export async function withEmailLimit<T>(
  db: Db,
  who: { orgId: string; fromEmail: string; env: string },
  send: () => Promise<T>,
): Promise<T> {
  if (who.env !== 'live') return send();
  const domain = domainOf(who.fromEmail);
  if (!(await claim(db, who.orgId, domain, await dailyLimit(db, who.orgId, domain)))) throw new EmailLimitReached();
  try {
    return await send();
  } catch (err) {
    await release(db, who.orgId, domain);
    throw err;
  }
}
