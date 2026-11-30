/**
 * Ack escalation processor (§19.9).
 * Sweeps announcements whose ack deadline passed + escalation delay elapsed,
 * finds non-responders, emails escalation contacts, optionally creates tickets.
 */

import { eq, and, lt, isNull } from 'drizzle-orm';
import {
  createDb,
  ackEscalationConfigs,
  ackEscalationContacts,
  ackEscalationEvents,
  announcementAcks,
  announcements,
  partners,
} from '../db/index.js';
import { webAppUrl } from '../lib/web-app-url.js';

export async function processAckEscalation(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
  const resendKey = process.env['RESEND_API_KEY'];
  const appUrl = webAppUrl();

  // Find escalation configs not yet fired whose fire window has passed
  const configs = await db.query.ackEscalationConfigs.findMany({
    where: isNull(ackEscalationConfigs.firedAt),
    with: { contacts: true },
  });

  for (const config of configs) {
    const ann = await db.query.announcements.findFirst({
      where: eq(announcements.id, config.announcementId),
      columns: { id: true, orgId: true, title: true, ackDeadlineAt: true },
    });
    if (!ann?.ackDeadlineAt) continue;

    // Fire time = deadline + delayHours
    const fireAt = new Date(ann.ackDeadlineAt.getTime() + config.delayHours * 3600_000);
    if (now < fireAt) continue;

    // Find non-responders (pending or extended = didn't confirm)
    const nonResponders = await db.query.announcementAcks.findMany({
      where: and(
        eq(announcementAcks.announcementId, ann.id),
        // 'pending' or 'extended' both count as unconfirmed for escalation
      ),
    });
    const unconfirmed = nonResponders.filter((a) => a.status !== 'acknowledged');
    if (unconfirmed.length === 0) {
      // All confirmed — mark fired and skip
      await db.update(ackEscalationConfigs).set({ firedAt: now }).where(eq(ackEscalationConfigs.id, config.id));
      continue;
    }

    // Resolve partner names for unconfirmed acks
    const unconfirmedPartners = await Promise.all(
      unconfirmed.map(async (a) => {
        const partner = await db.query.partners.findFirst({
          where: eq(partners.id, a.partnerId),
          columns: { id: true, name: true },
        });
        return { ack: a, partner };
      }),
    );

    // Build partner list for email body
    const partnerList = unconfirmedPartners.map(({ partner }) => `• ${partner?.name ?? 'Unknown'}`).join('\n');

    const contacts = config.contacts as Array<{ name: string; email: string }>;
    const subject = config.emailSubject ?? `Escalation: unconfirmed acknowledgments — "${ann.title}"`;
    const body =
      config.emailBody ??
      `Hi,\n\nThe following partners have not confirmed receipt of "${ann.title}" as of the deadline.\n\n${partnerList}\n\nPlease follow up directly.\n\nView details: ${appUrl}/announcements/${ann.id}`;

    // Email escalation contacts
    let emailSent = false;
    if (resendKey && contacts.length > 0) {
      const emailResult = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
          to: contacts.map((c) => c.email),
          subject,
          text: body,
          html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${body}</pre>`,
        }),
      }).catch(() => null);
      emailSent = !!emailResult?.ok;
    }

    // Record escalation events per non-responding partner
    for (const { partner } of unconfirmedPartners) {
      if (!partner) continue;

      let ticketUrl: string | null = null;
      if (config.createTicket && config.ticketProvider === 'linear') {
        const linearKey = process.env['LINEAR_API_KEY'];
        if (linearKey && config.ticketProject) {
          const ticketBody = {
            query: `mutation { issueCreate(input: { title: "Ack escalation: ${partner.name} — ${ann.title}", description: "Partner ${partner.name} has not acknowledged announcement '${ann.title}'. View: ${appUrl}/announcements/${ann.id}", teamId: "${config.ticketProject}" }) { issue { url } } }`,
          };
          const res = await fetch('https://api.linear.app/graphql', {
            method: 'POST',
            headers: { Authorization: linearKey, 'Content-Type': 'application/json' },
            body: JSON.stringify(ticketBody),
          }).catch(() => null);
          if (res?.ok) {
            const json = (await res.json()) as { data?: { issueCreate?: { issue?: { url?: string } } } };
            ticketUrl = json.data?.issueCreate?.issue?.url ?? null;
          }
        }
      }

      await db
        .insert(ackEscalationEvents)
        .values({
          configId: config.id,
          partnerId: partner.id,
          ticketUrl,
          emailSent,
        })
        .catch(() => {});
    }

    // Mark config as fired
    await db.update(ackEscalationConfigs).set({ firedAt: now }).where(eq(ackEscalationConfigs.id, config.id));

    console.log(
      `[ack-escalation] fired for announcement ${ann.id} — ${unconfirmed.length} non-responders, ${contacts.length} contacts emailed`,
    );
  }
}
