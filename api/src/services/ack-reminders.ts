import type { listPendingAcksWithPartner } from '../repositories/ack.js';

export type PendingAck = Awaited<ReturnType<typeof listPendingAcksWithPartner>>[number];

function reminderEmail(row: PendingAck, resendKey: string): Promise<Response> | null {
  const meta = (row.partnerMeta ?? {}) as Record<string, unknown>;
  const contactEmail = meta['contactEmail'];
  if (!row.ackToken || typeof contactEmail !== 'string') return null;
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
      to: contactEmail,
      subject: 'Reminder: your confirmation is needed',
      text: `Hi ${row.partnerName},\n\nThis is a reminder that your confirmation is needed.\n\nClick here to confirm: ${appUrl}/ack/${row.ackToken}\n\nIf you need more time, visit: ${appUrl}/ack/extend?token=${row.ackToken}`,
    }),
  });
}

/** Emails each pending partner who has a contact email. Returns how many sends the mail service accepted. */
export async function sendAckReminders(pending: PendingAck[], resendKey: string): Promise<number> {
  let sent = 0;
  for (const row of pending) {
    try {
      const request = reminderEmail(row, resendKey);
      if (!request) continue;
      const res = await request;
      if (res.ok) sent++;
    } catch {
      // one partner failing does not stop the rest
    }
  }
  return sent;
}
