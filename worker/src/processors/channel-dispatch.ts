/**
 * channel-dispatch processor — sends a single announcement to a single channel.
 * Used for local-time scheduling where each channel gets its own delayed job.
 */

import { eq, and, count } from 'drizzle-orm';
import {
  createDb,
  announcements,
  channels,
  variants,
  deliveryLog,
  platformConnections,
  orgs,
  whatsappSessions,
  frequencyLog,
} from '../db/index.js';
import { sendSlackMessage } from '../senders/slack.js';
import { sendTelegramMessage } from '../senders/telegram.js';
import { sendDiscordMessage } from '../senders/discord.js';
import { sendWhatsAppMessage } from '../senders/whatsapp.js';
import { sendTeamsMessage } from '../senders/teams.js';
import { sendSmsMessage } from '../senders/sms.js';
import { sendEmailMessage } from '../senders/email.js';
import { sendLineMessage } from '../senders/line.js';
import { sendViberMessage } from '../senders/viber.js';
import { sendGoogleChatMessage } from '../senders/google-chat.js';
import { sendMattermostMessage } from '../senders/mattermost.js';
import { sendRocketchatMessage } from '../senders/rocketchat.js';

export type ChannelDispatchJob = {
  announcementId: string;
  channelId: string;
  env: string;
};

export async function processChannelDispatch(data: ChannelDispatchJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { announcementId, channelId, env } = data;

  const announcement = await db.query.announcements.findFirst({
    where: eq(announcements.id, announcementId),
  });
  if (!announcement) throw new Error(`Announcement ${announcementId} not found`);

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, announcement.orgId),
    columns: { name: true, displayName: true, logoUrl: true, emailFromName: true, emailDomain: true, emailDomainVerified: true, emergencyStopActive: true },
  });

  if (org?.emergencyStopActive && env === 'live') {
    await db.update(deliveryLog)
      .set({ status: 'skipped', error: 'Emergency stop active' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    return;
  }

  const branding = {
    displayName: org?.displayName ?? null,
    logoUrl: org?.logoUrl ?? null,
    emailFromName: org?.emailFromName ?? null,
  };
  const orgName = org?.displayName || org?.name || process.env['APP_NAME'] || 'ChannelOps';

  const channel = await db.query.channels.findFirst({ where: eq(channels.id, channelId) });
  if (!channel || channel.env !== env) return;

  const variant = await db.query.variants.findFirst({
    where: and(eq(variants.announcementId, announcementId), eq(variants.platform, channel.platform)),
  });

  if (!variant) {
    await db.update(deliveryLog)
      .set({ status: 'skipped' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    return;
  }

  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, channel.platformConnectionId),
  });
  if (!conn) return;

  const meta = conn.meta as Record<string, string> | null;
  const encryptedToken = meta?.['token'];
  if (!encryptedToken) return;

  const payload = variant.payload as { title: string; text: string };

  try {
    let messageId = '';

    if (channel.platform === 'slack') {
      ({ messageId } = await sendSlackMessage(encryptedToken, channel.externalId, payload, branding));
    } else if (channel.platform === 'telegram') {
      ({ messageId } = await sendTelegramMessage(encryptedToken, channel.externalId, payload, branding));
    } else if (channel.platform === 'discord') {
      ({ messageId } = await sendDiscordMessage(encryptedToken, channel.externalId, payload));
    } else if (channel.platform === 'teams') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendTeamsMessage(decryptSecret(encryptedToken), payload, branding));
    } else if (channel.platform === 'whatsapp') {
      const session = await db.query.whatsappSessions.findFirst({
        where: eq(whatsappSessions.channelId, channel.id),
      });
      if (session?.sessionExpiresAt && session.sessionExpiresAt < new Date()) {
        if (session.fallbackTemplateId) {
          const phoneNumberId = meta?.['phoneNumberId'] ?? '';
          const res = await fetch(
            `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${encryptedToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: channel.externalId,
                type: 'template',
                template: {
                  name: session.fallbackTemplateId,
                  language: { code: 'en_US' },
                  components: [{ type: 'body', parameters: [{ type: 'text', text: payload.title }] }],
                },
              }),
            }
          );
          const json = await res.json() as { messages?: Array<{ id: string }> };
          messageId = json.messages?.[0]?.id ?? '';
        } else {
          throw new Error('WhatsApp session expired — renew in platform connections');
        }
      } else {
        const phoneNumberId = meta?.['phoneNumberId'] ?? '';
        if (!phoneNumberId) throw new Error('WhatsApp phoneNumberId missing');
        ({ messageId } = await sendWhatsAppMessage(encryptedToken, phoneNumberId, channel.externalId, payload, orgName));
      }
    } else if (channel.platform === 'sms') {
      const accountSid = meta?.['accountSid'] ?? '';
      const fromNumber = meta?.['fromNumber'] ?? '';
      if (!accountSid || !fromNumber) throw new Error('SMS missing accountSid or fromNumber');
      ({ messageId } = await sendSmsMessage(accountSid, encryptedToken, fromNumber, channel.externalId, payload, orgName));
    } else if (channel.platform === 'email') {
      const connFromEmail = meta?.['fromEmail'] ?? '';
      const fromName = meta?.['fromName'] ?? '';
      if (!connFromEmail) throw new Error('Email missing fromEmail');
      const fromEmail = org?.emailDomain && org.emailDomainVerified ? `noreply@${org.emailDomain}` : connFromEmail;
      ({ messageId } = await sendEmailMessage(fromEmail, fromName, channel.externalId, payload, branding.emailFromName, announcement.orgId, branding));
    } else if (channel.platform === 'line') {
      ({ messageId } = await sendLineMessage(encryptedToken, channel.externalId, payload, orgName));
    } else if (channel.platform === 'viber') {
      ({ messageId } = await sendViberMessage(encryptedToken, channel.externalId, payload, orgName));
    } else if (channel.platform === 'google_chat') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendGoogleChatMessage(decryptSecret(encryptedToken), payload));
    } else if (channel.platform === 'mattermost') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendMattermostMessage(decryptSecret(encryptedToken), payload));
    } else if (channel.platform === 'rocketchat') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendRocketchatMessage(decryptSecret(encryptedToken), payload));
    } else {
      await db.update(deliveryLog)
        .set({ status: 'skipped' })
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
      return;
    }

    await db.update(deliveryLog)
      .set({ status: 'sent', sentAt: new Date(), messageId })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));

    if (channel.partnerId) {
      await db.insert(frequencyLog).values({
        orgId: announcement.orgId,
        partnerId: channel.partnerId,
        announcementId,
        sentAt: new Date(),
      });
    }
  } catch (err) {
    await db.update(deliveryLog)
      .set({ status: 'failed', error: err instanceof Error ? err.message : String(err) })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    throw err;
  }

  // Check if all delivery_log rows for this announcement are done — if so, mark sent
  if (env === 'live') {
    const [pending] = await db
      .select({ cnt: count() })
      .from(deliveryLog)
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.status, 'pending')));

    if ((pending?.cnt ?? 0) === 0) {
      await db.update(announcements)
        .set({ status: 'sent', updatedAt: new Date() })
        .where(eq(announcements.id, announcementId));
    }
  }
}
