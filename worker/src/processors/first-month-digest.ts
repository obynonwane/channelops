/**
 * Daily sweep: send first-month activity digest to orgs that signed up ~30 days ago.
 * Runs once per org, tracked by orgs.first_month_digest_sent_at.
 */
import { and, isNull, gte, lt, eq, count, sql } from 'drizzle-orm';
import { createDb, orgs, users, announcements, channels, partners, deliveryLog } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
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
    .where(
      and(
        isNull(orgs.firstMonthDigestSentAt),
        gte(orgs.createdAt, windowStart),
        lt(orgs.createdAt, windowEnd),
      )
    );

  for (const org of eligibleOrgs) {
    try {
      // Collect stats
      const [annCount] = await db
        .select({ count: count() })
        .from(announcements)
        .where(eq(announcements.orgId, org.id));
      const [channelCount] = await db
        .select({ count: count() })
        .from(channels)
        .where(eq(channels.orgId, org.id));
      const [partnerCount] = await db
        .select({ count: count() })
        .from(partners)
        .where(eq(partners.orgId, org.id));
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

      const subject = `Your first 30 days on ChannelOps — here's what you accomplished`;
      const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0F0E0C;background:#fff}
  .header{background:#C84000;color:#fff;padding:24px;border-radius:8px;margin-bottom:24px}
  .header h1{margin:0;font-size:22px;font-weight:700}
  .header p{margin:8px 0 0;opacity:0.85;font-size:14px}
  .stats{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin:24px 0}
  .stat{background:#F7F6F3;border-radius:8px;padding:16px;text-align:center}
  .stat .n{font-size:32px;font-weight:700;color:#C84000}
  .stat .l{font-size:12px;color:#666;margin-top:4px}
  .cta{text-align:center;margin:28px 0}
  .cta a{background:#C84000;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;font-size:15px}
  .footer{border-top:1px solid #E5E3DF;margin-top:32px;padding-top:16px;font-size:12px;color:#888}
</style>
</head>
<body>
  <div class="header">
    <h1>Your first 30 days on ChannelOps 🎉</h1>
    <p>Here's what ${org.name} accomplished since signing up.</p>
  </div>
  <div class="stats">
    <div class="stat"><div class="n">${annTotal}</div><div class="l">Announcements sent</div></div>
    <div class="stat"><div class="n">${channelTotal}</div><div class="l">Channels connected</div></div>
    <div class="stat"><div class="n">${partnerTotal}</div><div class="l">Partners in network</div></div>
    <div class="stat"><div class="n">${deliveredTotal}</div><div class="l">Successful deliveries</div></div>
  </div>
  ${annTotal === 0 ? `<p style="text-align:center;color:#666;font-size:14px">You haven't sent your first announcement yet — <a href="${appUrl}/announcements/new" style="color:#C84000">get started now</a>.</p>` : ''}
  <div class="cta"><a href="${appUrl}/analytics">See full analytics →</a></div>
  <div class="footer"><p>You received this because you are the owner of ${org.name} on ChannelOps. <a href="${appUrl}">Open dashboard</a></p></div>
</body>
</html>`;

      await sendEmail({
        to: owner.email,
        subject,
        html,
        text: `Your first 30 days on ChannelOps\n\nAnnouncements sent: ${annTotal}\nChannels connected: ${channelTotal}\nPartners: ${partnerTotal}\nDeliveries: ${deliveredTotal}\n\nView analytics: ${appUrl}/analytics`,
        from: fromEmail,
      }).catch(err => console.error('[first-month-digest] email failed', err));

      // Mark as sent
      await db
        .update(orgs)
        .set({ firstMonthDigestSentAt: now })
        .where(eq(orgs.id, org.id));
    } catch (err) {
      console.error(`[first-month-digest] failed for org ${org.id}:`, err);
    }
  }
}
