/**
 * Daily sweep: find orgs whose trial expires in exactly 7 or 3 days,
 * or expired today. Sends notification emails to org owners + admins.
 */
import { and, eq, gte, lt } from 'drizzle-orm';
import { createDb, orgs } from '../db/index.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';

export async function processTrialNotifications(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';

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
}
