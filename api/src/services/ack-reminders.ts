import { apiPublicUrl } from '../lib/public-url.js';
import { sendEmail } from './mailer.js';
import { ackReminderEmail } from './email-templates.js';
import type { listPendingAcksWithPartner } from '../repositories/ack.js';

export type PendingAck = Awaited<ReturnType<typeof listPendingAcksWithPartner>>[number];

function reminderEmail(row: PendingAck): Promise<string> | null {
  const meta = (row.partnerMeta ?? {}) as Record<string, unknown>;
  const contactEmail = meta['contactEmail'];
  if (!row.ackToken || typeof contactEmail !== 'string') return null;
  const appUrl = apiPublicUrl().replace(/\/+$/, '');
  return sendEmail({
    to: contactEmail,
    subject: 'Reminder: your confirmation is needed',
    html: ackReminderEmail({
      partnerName: row.partnerName ?? 'there',
      confirmUrl: `${appUrl}/ack/${row.ackToken}`,
      extendUrl: `${appUrl}/ack/extend?token=${row.ackToken}`,
    }),
    text: `Hi ${row.partnerName ?? 'there'},\n\nThis is a reminder that your confirmation is needed.\n\nClick here to confirm: ${appUrl}/ack/${row.ackToken}\n\nIf you need more time, visit: ${appUrl}/ack/extend?token=${row.ackToken}`,
  });
}

/** Emails each pending partner who has a contact email. Returns how many sends the mail service accepted. */
export async function sendAckReminders(pending: PendingAck[]): Promise<number> {
  let sent = 0;
  for (const row of pending) {
    try {
      const request = reminderEmail(row);
      if (!request) continue;
      await request;
      sent++;
    } catch {
      // one partner failing does not stop the rest
    }
  }
  return sent;
}
