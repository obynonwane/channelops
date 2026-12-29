import { z } from 'zod';
import { bareAddress, domainOf, type EmailEvent, type EmailProvider } from './provider.js';
import { confirmSubscription, readEnvelope, verifySns, type SnsMessage } from './ses-sns.js';

const recipient = z.object({
  emailAddress: z.string(),
  status: z.string().optional(),
  diagnosticCode: z.string().optional(),
});

const notice = z.object({
  eventType: z.string().optional(),
  mail: z.object({ source: z.string().optional() }).optional(),
  notificationType: z.string().optional(),
  bounce: z
    .object({
      bounceType: z.string(),
      feedbackId: z.string().optional(),
      bouncedRecipients: z.array(recipient),
    })
    .optional(),
  complaint: z
    .object({
      feedbackId: z.string().optional(),
      complainedRecipients: z.array(z.object({ emailAddress: z.string() })),
    })
    .optional(),
});

/** A permanent bounce is hard; a transient or undetermined one is soft. One event for each recipient the notice names. */
function toEvents(message: string, snsId: string): EmailEvent[] {
  let json: unknown;
  try {
    json = JSON.parse(message);
  } catch {
    return [];
  }
  const parsed = notice.safeParse(json);
  if (!parsed.success) return [];
  const kind = parsed.data.eventType ?? parsed.data.notificationType;
  const { bounce, complaint } = parsed.data;
  const domain = domainOf(parsed.data.mail?.source);
  const from = domain ? { domain } : {};
  if (kind === 'Bounce' && bounce) {
    const hard = bounce.bounceType === 'Permanent';
    return bounce.bouncedRecipients.map((r) => {
      const address = bareAddress(r.emailAddress);
      return {
        type: 'bounced',
        eventId: `${bounce.feedbackId ?? snsId}:${address}`,
        address,
        hard,
        ...(r.status && { code: r.status }),
        ...from,
      };
    });
  }
  if (kind === 'Complaint' && complaint) {
    return complaint.complainedRecipients.map((r) => {
      const address = bareAddress(r.emailAddress);
      return { type: 'complained', eventId: `${complaint.feedbackId ?? snsId}:${address}`, address, ...from };
    });
  }
  return [];
}

export function sesEvents(fetchImpl: typeof fetch): NonNullable<EmailProvider['events']> {
  return {
    async parse({ rawBody }) {
      const message: SnsMessage = readEnvelope(rawBody);
      await verifySns(message, fetchImpl);
      if (message.Type === 'SubscriptionConfirmation') {
        await confirmSubscription(message, fetchImpl);
        return [];
      }
      return message.Type === 'Notification' ? toEvents(message.Message, message.MessageId) : [];
    },
  };
}
