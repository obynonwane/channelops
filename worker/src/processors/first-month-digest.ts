/**
 * Daily sweep: send first-month activity digest to orgs that signed up ~30 days ago.
 * Runs once per org, tracked by orgs.first_month_digest_sent_at.
 */
import { and, isNull, gte, lt, eq, count, sql } from 'drizzle-orm';
import { createDb, orgs, users, announcements, channels, partners, deliveryLog } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { appName, esc, statTiles, wrapEmail } from '../services/email-templates.js';
import { webAppUrl } from '../lib/web-app-url.js';

export async function processFirstMonthDigest(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
  const appUrl = webAppUrl();
  const fromEmail = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';

  // Find orgs created 29.5–30.5 days ago that haven't received a digest yet
  const windowStart = new Date(now.getTime() - 30.5 * 24 * 60 * 60 * 1000);
  const windowEnd = new Date(now.getTime() - 29.5 * 24 * 60 * 60 * 1000);

  const eligibleOrgs = await db
    .select({ id: orgs.id, name: orgs.name, createdAt: orgs.createdAt })
    .from(orgs)
    .where(and(isNull(orgs.firstMonthDigestSentAt), gte(orgs.createdAt, windowStart), lt(orgs.createdAt, windowEnd)));

  for (const org of eligibleOrgs) {
    try {
      // Collect stats
      const [annCount] = await db.select({ count: count() }).from(announcements).where(eq(announcements.orgId, org.id));
      const [channelCount] = await db
        .select({ count: count() })
        .from(channels)
        .where(and(eq(channels.orgId, org.id), isNull(channels.removedAt)));
      const [partnerCount] = await db.select({ count: count() }).from(partners).where(eq(partners.orgId, org.id));
      const [deliveredCount] = await db
        .select({ count: sql<number>`count(*)` })
        .from(deliveryLog)
        .innerJoin(announcements, eq(deliveryLog.announcementId, announcements.id))
        .where(and(eq(announcements.orgId, org.id), eq(deliveryLog.status, 'delivered')));

      const annTotal = Number(annCount?.count ?? 0);
      const channelTotal = Number(channelCount?.count ?? 0);
      const partnerTotal = Number(partnerCount?.count ?? 0);
      const deliveredTotal = Number(deliveredCount?.count ?? 0);

      // Find org owner email
      const owner = await db.query.users.findFirst({
        where: and(eq(users.orgId, org.id), eq(users.orgRole, 'org_owner')),
        columns: { email: true, name: true },
      });

      if (!owner) continue;

      const subject = `Your first 30 days on ${appName()}: here is what you did`;
      const html = wrapEmail({
        preheader: `Here is what ${org.name} did in its first month.`,
        heading: `Your first 30 days on ${appName()}`,
        body: `<p style="margin:0 0 20px;">Here is what <strong>${esc(org.name)}</strong> has done since signing up.</p>${statTiles(
          [
            { value: annTotal, label: 'Announcements sent' },
            { value: channelTotal, label: 'Channels connected' },
            { value: partnerTotal, label: 'Partners in your network' },
            { value: deliveredTotal, label: 'Messages delivered' },
          ],
        )}${annTotal === 0 ? `<p style="margin:0 0 20px;">You have not sent your first announcement yet. It takes about three minutes.</p>` : ''}`,
        cta:
          annTotal === 0
            ? { label: 'Write your first announcement', url: `${appUrl}/announcements/new` }
            : { label: 'See your results', url: `${appUrl}/analytics` },
        footerText: `You received this because you are the owner of ${org.name} on ${appName()}.`,
      });

      await sendEmail({
        to: owner.email,
        subject,
        html,
        text: `Your first 30 days on ${appName()}\n\nAnnouncements sent: ${annTotal}\nChannels connected: ${channelTotal}\nPartners: ${partnerTotal}\nDeliveries: ${deliveredTotal}\n\nView analytics: ${appUrl}/analytics`,
        from: fromEmail,
      }).catch((err) => console.error('[first-month-digest] email failed', err));

      // Mark as sent
      await db.update(orgs).set({ firstMonthDigestSentAt: now }).where(eq(orgs.id, org.id));
    } catch (err) {
      console.error(`[first-month-digest] failed for org ${org.id}:`, err);
    }
  }
}
