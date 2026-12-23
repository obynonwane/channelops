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
import { escalationEmail } from '../services/email-templates.js';
import { emailConfigured, sendEmail } from '../services/mailer.js';
import { orgIsReadOnly } from '../lib/read-only.js';

export async function createLinearTicket(opts: {
  teamId: string;
  partnerName: string;
  announcementTitle: string;
  announcementUrl: string;
}): Promise<string | null> {
  const linearKey = process.env['LINEAR_API_KEY'];
  if (!linearKey) return null;
  const { teamId, partnerName, announcementTitle, announcementUrl } = opts;
  const query = 'mutation ($input: IssueCreateInput!) { issueCreate(input: $input) { issue { url } } }';
  const input = {
    title: `Ack escalation: ${partnerName} — ${announcementTitle}`,
    description: `Partner ${partnerName} has not acknowledged announcement '${announcementTitle}'. View: ${announcementUrl}`,
    teamId,
  };
  const res = await fetch('https://api.linear.app/graphql', {
    method: 'POST',
    headers: { Authorization: linearKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { input } }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as {
    data?: { issueCreate?: { issue?: { url?: string } } };
  } | null;
  return json?.data?.issueCreate?.issue?.url ?? null;
}

/** A channel with no partner confirms for itself and is named by its channel. */
async function withPartnerName(db: ReturnType<typeof createDb>, ack: typeof announcementAcks.$inferSelect) {
  const partner = ack.partnerId
    ? await db.query.partners.findFirst({
        where: eq(partners.id, ack.partnerId),
        columns: { id: true, name: true },
      })
    : null;
  return { ack, partner, name: partner?.name ?? ack.channelLabel ?? null };
}

export async function processAckEscalation(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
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
    if (await orgIsReadOnly(db, ann.orgId)) continue; // fires after payment clears: firedAt is still empty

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

    const unconfirmedPartners = await Promise.all(unconfirmed.map((ack) => withPartnerName(db, ack)));

    const partnerList = unconfirmedPartners.map(({ name }) => `• ${name ?? 'Unknown'}`).join('\n');

    const contacts = config.contacts as Array<{ name: string; email: string }>;
    const subject = config.emailSubject ?? `Escalation: unconfirmed acknowledgments — "${ann.title}"`;
    const body =
      config.emailBody ??
      `Hi,\n\nThe following partners have not confirmed receipt of "${ann.title}" as of the deadline.\n\n${partnerList}\n\nPlease follow up directly.\n\nView details: ${appUrl}/announcements/${ann.id}`;

    // Email escalation contacts
    let emailSent = false;
    if (emailConfigured() && contacts.length > 0) {
      const emailResult = await sendEmail({
        to: contacts.map((c) => c.email),
        subject,
        text: body,
        html: escalationEmail({ subject, text: body, announcementUrl: `${appUrl}/announcements/${ann.id}` }),
      }).catch(() => null);
      emailSent = emailResult !== null;
    }

    // Record escalation events per non-responding partner
    for (const { ack, partner, name } of unconfirmedPartners) {
      if (!name) continue;

      const ticketUrl =
        config.createTicket && config.ticketProvider === 'linear' && config.ticketProject
          ? await createLinearTicket({
              teamId: config.ticketProject,
              partnerName: name,
              announcementTitle: ann.title,
              announcementUrl: `${appUrl}/announcements/${ann.id}`,
            })
          : null;

      await db
        .insert(ackEscalationEvents)
        .values({
          configId: config.id,
          ...(partner ? { partnerId: partner.id } : { channelId: ack.channelId, channelLabel: ack.channelLabel }),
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
