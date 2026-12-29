import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { createDb, deliveryLog, emailDailySends, orgs, systemSettings } from '../db/index.js';

type Db = ReturnType<typeof createDb>;

export const EMAIL_LIMIT_NOTE =
  'Held: this sending domain reached its daily email limit. It will go out automatically tomorrow.';

const DEFAULTS = { start: 200, growth: 2, max: 50_000 };
const MAX_DOUBLINGS = 60;

const today = () => new Date().toISOString().slice(0, 10);
const domainOf = (fromEmail: string) => (fromEmail.split('@')[1] ?? fromEmail).trim().toLowerCase();

// A failed read throws, so the send is retried; falling back to the defaults would let a throttled organisation send past its cap.
async function numberSetting(db: Db, key: string, fallback: number | null): Promise<number | null> {
  const row = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, key), columns: { value: true } });
  const n = Number(row?.value);
  return row && Number.isFinite(n) && n > 0 ? n : fallback;
}

async function earlierSendingDays(db: Db, orgId: string, domain: string): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(emailDailySends)
    .where(
      and(
        eq(emailDailySends.orgId, orgId),
        eq(emailDailySends.domain, domain),
        lt(emailDailySends.day, today()),
        gt(emailDailySends.sent, 0),
      ),
    );
  return Number(rows[0]?.n ?? 0);
}

export async function dailyLimit(db: Db, orgId: string, domain: string): Promise<number> {
  const own = await numberSetting(db, `email_limit_org_${orgId}`, null);
  if (own !== null) return Math.floor(own);
  const [start, growth, max] = await Promise.all([
    numberSetting(db, 'email_limit_start_per_day', DEFAULTS.start),
    numberSetting(db, 'email_limit_growth_factor', DEFAULTS.growth),
    numberSetting(db, 'email_limit_max_per_day', DEFAULTS.max),
  ]);
  const days = Math.min(await earlierSendingDays(db, orgId, domain), MAX_DOUBLINGS);
  return Math.max(1, Math.min(max!, Math.floor(start! * growth! ** days)));
}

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

export const EMAIL_PAUSED_NOTE =
  'Held: email sending is paused for your organisation while we look at its bounce and complaint rates. It will go out once sending is resumed.';

export async function holdForEmailLimit(
  db: Db,
  where: { announcementId: string; channelId: string },
  note: string = EMAIL_LIMIT_NOTE,
): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'held', error: note })
    .where(and(eq(deliveryLog.announcementId, where.announcementId), eq(deliveryLog.channelId, where.channelId)));
}

export class EmailHeld extends Error {}

export class EmailLimitReached extends EmailHeld {
  constructor() {
    super(EMAIL_LIMIT_NOTE);
  }
}

export class EmailPaused extends EmailHeld {
  constructor() {
    super(EMAIL_PAUSED_NOTE);
  }
}

async function isPaused(db: Db, orgId: string): Promise<boolean> {
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { emailPausedAt: true } });
  return Boolean(org?.emailPausedAt);
}

// The place is taken before any credit is charged, so a held delivery costs nothing to try again.
export async function withEmailLimit<T>(
  db: Db,
  who: { orgId: string; fromEmail: string; env: string },
  send: () => Promise<T>,
): Promise<T> {
  if (who.env !== 'live') return send();
  if (await isPaused(db, who.orgId)) throw new EmailPaused();
  const domain = domainOf(who.fromEmail);
  if (!(await claim(db, who.orgId, domain, await dailyLimit(db, who.orgId, domain)))) throw new EmailLimitReached();
  try {
    return await send();
  } catch (err) {
    await release(db, who.orgId, domain);
    throw err;
  }
}
