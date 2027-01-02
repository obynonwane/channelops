import { and, eq } from 'drizzle-orm';
import { deliveryLog, whatsappSessions, whatsappTemplates } from '../db/index.js';
import type { createDb } from '../db/index.js';
import { NOTICE_TEMPLATE_NAME, noticeTitle } from '../lib/whatsapp-graph.js';
import { sendWhatsAppMediaMessage, sendWhatsAppMessage, sendWhatsAppTemplate } from '../senders/whatsapp.js';

type Db = ReturnType<typeof createDb>;

const NO_NOTICE =
  'WhatsApp needs an approved notification message before it can reach people who have not written first. Create one in Settings → WhatsApp templates.';

export type CloudSend = {
  db: Db;
  orgId: string;
  announcementId: string;
  channel: { id: string; externalId: string };
  connectionId: string;
  phoneNumberId: string;
  encryptedToken: string;
  payload: { title: string; text: string; attachmentUrls: string[] };
  orgName: string;
  senderName: string;
  resume: boolean;
  pay: () => Promise<void>;
};

/** `done`: the delivery was already settled, or is not this job's to send. */
export type CloudOutcome = { kind: 'sent' | 'waiting'; messageId: string } | { kind: 'done' };

const ofDelivery = (s: CloudSend) =>
  and(eq(deliveryLog.announcementId, s.announcementId), eq(deliveryLog.channelId, s.channel.id));

/** A reply job takes a waiting delivery in one step, so two replies close together cannot send the text twice. */
async function claimWaiting(s: CloudSend): Promise<boolean> {
  const claimed = await s.db
    .update(deliveryLog)
    .set({ status: 'pending' })
    .where(and(ofDelivery(s), eq(deliveryLog.status, 'waiting')))
    .returning({ id: deliveryLog.id });
  if (claimed.length > 0) return true;
  const row = await s.db.query.deliveryLog.findFirst({ where: ofDelivery(s), columns: { status: true } });
  return row?.status === 'pending';
}

async function windowIsOpen(s: CloudSend): Promise<boolean> {
  const session = await s.db.query.whatsappSessions.findFirst({ where: eq(whatsappSessions.channelId, s.channel.id) });
  return !!session?.sessionExpiresAt && session.sessionExpiresAt > new Date();
}

async function sendFullText(s: CloudSend): Promise<CloudOutcome> {
  if (!s.resume) await s.pay();
  const { messageId } = await sendWhatsAppMessage(
    s.encryptedToken,
    s.phoneNumberId,
    s.channel.externalId,
    s.payload,
    s.orgName,
  );
  const first = s.payload.attachmentUrls[0];
  if (first) {
    await sendWhatsAppMediaMessage({
      phoneNumberId: s.phoneNumberId,
      token: s.encryptedToken,
      to: s.channel.externalId,
      url: first,
    });
  }
  return { kind: 'sent', messageId };
}

async function sendNotice(s: CloudSend): Promise<CloudOutcome> {
  const template = await s.db.query.whatsappTemplates.findFirst({
    where: and(
      eq(whatsappTemplates.orgId, s.orgId),
      eq(whatsappTemplates.connectionId, s.connectionId),
      eq(whatsappTemplates.templateName, NOTICE_TEMPLATE_NAME),
      eq(whatsappTemplates.status, 'APPROVED'),
    ),
  });
  if (!template) {
    await s.db.update(deliveryLog).set({ status: 'failed', error: NO_NOTICE }).where(ofDelivery(s));
    return { kind: 'done' };
  }
  await s.pay();
  const { messageId } = await sendWhatsAppTemplate(s.encryptedToken, s.phoneNumberId, s.channel.externalId, {
    name: template.templateName,
    language: template.language,
    sender: s.senderName,
    title: noticeTitle(s.payload.title),
  });
  return { kind: 'waiting', messageId };
}

/**
 * Inside the 24 hour window the full text goes out. Outside it, only the approved notice template can, and the
 * delivery then waits for the partner's reply (ADR 0045). A reply job sends the full text without charging again.
 */
export async function sendWhatsAppCloud(s: CloudSend): Promise<CloudOutcome> {
  if (s.resume) return (await claimWaiting(s)) ? sendFullText(s) : { kind: 'done' };
  return (await windowIsOpen(s)) ? sendFullText(s) : sendNotice(s);
}
