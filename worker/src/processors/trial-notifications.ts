/**
 * Daily sweep:
 * - Trial expiry warnings (7 days, 3 days, today)
 * - Annual subscription renewal warnings (30 days, 7 days before renewal)
 */
import { and, eq, gte, lt, isNotNull, ne } from 'drizzle-orm';
import { createDb, orgs } from '../db/index.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { webAppUrl } from '../lib/web-app-url.js';

export async function processTrialNotifications(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
  const appUrl = webAppUrl();

  // Window helpers: start/end of day N from now (UTC)
  function dayWindow(daysAhead: number): { start: Date; end: Date } {
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() + daysAhead);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    return { start, end };
  }

  // Trials expiring in 7 days
  const sevenDay = dayWindow(7);
  const expiring7 = await db.query.orgs.findMany({
    where: and(
      eq(orgs.plan, 'trial'),
      gte(orgs.trialEndsAt!, sevenDay.start),
      lt(orgs.trialEndsAt!, sevenDay.end),
    ),
    columns: { id: true, name: true, trialEndsAt: true },
  });
  for (const org of expiring7) {
    await notifyOrgAdmins(
      org.id,
      'Your trial ends in 7 days',
      `Your free trial for ${org.name} ends in 7 days (${org.trialEndsAt?.toDateString() ?? ''}).\n\nUpgrade to keep your channels connected and continue sending announcements: ${appUrl}/settings/billing`,
    ).catch(() => {});
  }

  // Trials expiring in 3 days
  const threeDay = dayWindow(3);
  const expiring3 = await db.query.orgs.findMany({
    where: and(
      eq(orgs.plan, 'trial'),
      gte(orgs.trialEndsAt!, threeDay.start),
      lt(orgs.trialEndsAt!, threeDay.end),
    ),
    columns: { id: true, name: true, trialEndsAt: true },
  });
  for (const org of expiring3) {
    await notifyOrgAdmins(
      org.id,
      'Your trial ends in 3 days — action required',
      `Your free trial for ${org.name} ends in 3 days.\n\nAfter your trial ends, sending will be paused. Upgrade now to avoid any interruption: ${appUrl}/settings/billing`,
    ).catch(() => {});
  }

  // Trials that expired today
  const todayWindow = dayWindow(0);
  const expiredToday = await db.query.orgs.findMany({
    where: and(
      eq(orgs.plan, 'trial'),
      gte(orgs.trialEndsAt!, todayWindow.start),
      lt(orgs.trialEndsAt!, now),
    ),
    columns: { id: true, name: true },
  });
  for (const org of expiredToday) {
    await notifyOrgAdmins(
      org.id,
      'Your trial has ended',
      `Your free trial for ${org.name} has ended. Sending announcements has been paused.\n\nUpgrade to restore access and keep your partner network connected: ${appUrl}/settings/billing`,
    ).catch(() => {});
  }

  // Annual renewal warnings — PRD §9.2
  // Notify owners 30 days and 7 days before subscription renews

  const thirtyDay = dayWindow(30);
  const renewing30 = await db.query.orgs.findMany({
    where: and(
      ne(orgs.plan, 'trial'),
      isNotNull(orgs.subscriptionRenewsAt),
      gte(orgs.subscriptionRenewsAt!, thirtyDay.start),
      lt(orgs.subscriptionRenewsAt!, thirtyDay.end),
    ),
    columns: { id: true, name: true, plan: true, subscriptionRenewsAt: true },
  });
  for (const org of renewing30) {
    const renewDate = org.subscriptionRenewsAt?.toDateString() ?? '';
    await notifyOrgAdmins(
      org.id,
      `Your ${org.plan} plan renews in 30 days`,
      `Your ChannelOps ${org.plan} plan for ${org.name} will renew on ${renewDate}.\n\nMake sure your payment method is up to date: ${appUrl}/settings/billing`,
    ).catch(() => {});
  }

  const sevenDayRenewal = dayWindow(7);
  const renewing7 = await db.query.orgs.findMany({
    where: and(
      ne(orgs.plan, 'trial'),
      isNotNull(orgs.subscriptionRenewsAt),
      gte(orgs.subscriptionRenewsAt!, sevenDayRenewal.start),
      lt(orgs.subscriptionRenewsAt!, sevenDayRenewal.end),
    ),
    columns: { id: true, name: true, plan: true, subscriptionRenewsAt: true },
  });
  for (const org of renewing7) {
    const renewDate = org.subscriptionRenewsAt?.toDateString() ?? '';
    await notifyOrgAdmins(
      org.id,
      `Your ${org.plan} plan renews in 7 days — action required if card expired`,
      `Your ChannelOps ${org.plan} plan for ${org.name} renews on ${renewDate}.\n\nVerify your payment method is valid to avoid any interruption: ${appUrl}/settings/billing`,
    ).catch(() => {});
  }
}
