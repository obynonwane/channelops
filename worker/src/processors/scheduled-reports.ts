/**
 * Daily sweep: send scheduled delivery reports (weekly/monthly) to recipient emails.
 * Generates a CSV of announcement delivery stats and emails it via Resend.
 */
import { and, eq, lte, sql } from 'drizzle-orm';
import { createDb, scheduledReports, announcements, deliveryLog, spaces } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { webAppUrl } from '../lib/web-app-url.js';
import { scheduledReportEmail } from '../services/email-templates.js';

function nextSendAt(frequency: string): Date {
  const now = new Date();
  if (frequency === 'weekly') {
    const d = new Date(now);
    const day = d.getUTCDay();
    const daysUntilMonday = day === 0 ? 1 : 8 - day;
    d.setUTCDate(d.getUTCDate() + daysUntilMonday);
    d.setUTCHours(8, 0, 0, 0);
    return d;
  }
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 8, 0, 0, 0));
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return 'No data for this period\n';
  const headers = Object.keys(rows[0]!);
  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const v = String(row[h] ?? '');
          return v.includes(',') || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v;
        })
        .join(','),
    ),
  ];
  return lines.join('\n');
}

async function sendReportEmail(opts: {
  to: string;
  reportName: string;
  frequency: 'weekly' | 'monthly';
  periodStart: Date;
  now: Date;
  csv: string;
  appUrl: string;
  fromEmail: string;
}): Promise<void> {
  const day = opts.now.toISOString().slice(0, 10);
  await sendEmail({
    to: opts.to,
    subject: `${opts.reportName} — ${opts.frequency} delivery report`,
    html: scheduledReportEmail({
      reportName: opts.reportName,
      frequency: opts.frequency,
      periodStart: opts.periodStart.toISOString().slice(0, 10),
      periodEnd: day,
      analyticsUrl: `${opts.appUrl}/analytics`,
    }),
    text: `Your ${opts.frequency} delivery report for ${opts.reportName} is attached.\n\nView full analytics: ${opts.appUrl}/analytics`,
    from: opts.fromEmail,
    attachments: [
      {
        filename: `${opts.reportName.replace(/[^a-z0-9]/gi, '_')}_${day}.csv`,
        content: Buffer.from(opts.csv).toString('base64'),
        content_type: 'text/csv',
      },
    ],
  }).catch((err) => console.error('[scheduled-reports] email failed', err));
}

export async function processScheduledReports(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
  const appUrl = webAppUrl();
  const fromEmail = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';

  const dueReports = await db
    .select()
    .from(scheduledReports)
    .where(and(eq(scheduledReports.active, true), lte(scheduledReports.nextSendAt, now)));

  for (const report of dueReports) {
    try {
      // Determine period: weekly = last 7 days, monthly = last 30 days
      const periodDays = report.frequency === 'weekly' ? 7 : 30;
      const periodStart = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

      // Build query for announcements in this org (+ optional space filter)
      const annQuery = db
        .select({
          id: announcements.id,
          name: sql<string>`COALESCE(${announcements.emailSubject}, 'Untitled')`,
          createdAt: announcements.createdAt,
          status: announcements.status,
        })
        .from(announcements)
        .where(
          and(
            eq(announcements.orgId, report.orgId),
            ...(report.spaceId ? [eq(announcements.spaceId, report.spaceId)] : []),
          ),
        );

      const annRows = await annQuery;

      // For each announcement, count delivered/failed from delivery_log
      const csvRows: Record<string, unknown>[] = [];
      for (const ann of annRows) {
        const stats = await db
          .select({
            delivered: sql<number>`COUNT(*) FILTER (WHERE ${deliveryLog.status} = 'delivered')`,
            failed: sql<number>`COUNT(*) FILTER (WHERE ${deliveryLog.status} = 'failed' OR ${deliveryLog.status} = 'permanently_failed')`,
            total: sql<number>`COUNT(*)`,
          })
          .from(deliveryLog)
          .where(eq(deliveryLog.announcementId, ann.id));

        const s = stats[0] ?? { delivered: 0, failed: 0, total: 0 };
        csvRows.push({
          Announcement: ann.name,
          Status: ann.status,
          Date: ann.createdAt?.toISOString().slice(0, 10) ?? '',
          'Channels sent': s.total,
          Delivered: s.delivered,
          Failed: s.failed,
          'Delivery rate': s.total > 0 ? `${Math.round((Number(s.delivered) / Number(s.total)) * 100)}%` : 'N/A',
        });
      }

      const csv = toCsv(csvRows);
      const periodLabel = report.frequency === 'weekly' ? 'weekly' : 'monthly';

      const recipients = (report.recipientEmails as string[]) ?? [];
      for (const email of recipients) {
        await sendReportEmail({
          to: email,
          reportName: report.name,
          frequency: periodLabel,
          periodStart,
          now,
          csv,
          appUrl,
          fromEmail,
        });
      }

      // Update last_sent_at and calculate next send
      await db
        .update(scheduledReports)
        .set({ lastSentAt: now, nextSendAt: nextSendAt(report.frequency) })
        .where(eq(scheduledReports.id, report.id));
    } catch (err) {
      console.error(`[scheduled-reports] failed for report ${report.id}:`, err);
    }
  }
}
