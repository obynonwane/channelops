/**
 * Announcement processor — runs inside BullMQ worker.
 * Reads variants from DB, fans out to channels, updates delivery_log.
 */

import { eq, and } from 'drizzle-orm';
import {
  createDb,
  announcements,
  channels,
  channelSpaceAssignments,
  variants,
  deliveryLog,
  platformConnections,
  orgs,
  whatsappSessions,
  frequencyLog,
} from '../db/index.js';
import type { DispatchJob } from './types.js';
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

export type { DispatchJob };

export async function processAnnouncement(data: DispatchJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { announcementId, env } = data;

  // Load announcement.
  const announcement = await db.query.announcements.findFirst({
    where: eq(announcements.id, announcementId),
  });
  if (!announcement) throw new Error(`Announcement ${announcementId} not found`);

  // Load org branding (display name, logo, email from-name) + safety flags.
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, announcement.orgId),
    columns: { name: true, displayName: true, logoUrl: true, emailFromName: true, emailDomain: true, emailDomainVerified: true, emergencyStopActive: true },
  });

  // Abort live sends immediately if emergency stop is active.
  if (org?.emergencyStopActive && env === 'live') {
    await db
      .update(announcements)
      .set({ status: 'scheduled', updatedAt: new Date() })
      .where(eq(announcements.id, announcementId));
    throw new Error('Emergency stop is active — send aborted');
  }

  const branding = {
    displayName: org?.displayName ?? null,
    logoUrl: org?.logoUrl ?? null,
    emailFromName: org?.emailFromName ?? null,
  };
  // Effective sender name: custom display name (Growth+) or registered org name.
  const orgName = org?.displayName || org?.name || 'ChannelOps';

  // Get channels for this space + env.
  const assignments = await db.query.channelSpaceAssignments.findMany({
    where: eq(channelSpaceAssignments.spaceId, announcement.spaceId),
  });

  const channelIds = assignments.map(a => a.channelId);
  if (channelIds.length === 0) return;

  const targetChannels = await db.query.channels.findMany({
    where: and(
      // Only channels matching the env (live or test).
      eq(channels.env, env)
    ),
  });

  const filteredChannels = targetChannels.filter(ch =>
    channelIds.includes(ch.id)
  );

  // Process each channel.
  for (const channel of filteredChannels) {
    // Find variant for this channel's platform.
    const variant = await db.query.variants.findFirst({
      where: and(
        eq(variants.announcementId, announcementId),
        eq(variants.platform, channel.platform)
      ),
    });

    if (!variant) {
      // No variant for this platform — mark skipped.
      await db
        .update(deliveryLog)
        .set({ status: 'skipped' })
        .where(
          and(
            eq(deliveryLog.announcementId, announcementId),
            eq(deliveryLog.channelId, channel.id)
          )
        );
      continue;
    }

    // Get the platform connection for the token.
    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, channel.platformConnectionId),
    });
    if (!conn) continue;

    const meta = conn.meta as Record<string, string> | null;
    const encryptedToken = meta?.['token'];
    if (!encryptedToken) continue;

    const payload = variant.payload as { title: string; text: string };

    try {
      let messageId = '';

      if (channel.platform === 'slack') {
        ({ messageId } = await sendSlackMessage(
          encryptedToken,
          channel.externalId,
          payload,
          branding
        ));
      } else if (channel.platform === 'telegram') {
        ({ messageId } = await sendTelegramMessage(
          encryptedToken,
          channel.externalId,
          payload,
          branding
        ));
      } else if (channel.platform === 'discord') {
        ({ messageId } = await sendDiscordMessage(
          encryptedToken,
          channel.externalId,
          payload
        ));
      } else if (channel.platform === 'teams') {
        const { decryptSecret } = await import('../db/index.js');
        const webhookUrl = decryptSecret(encryptedToken);
        ({ messageId } = await sendTeamsMessage(webhookUrl, payload, branding));
      } else if (channel.platform === 'whatsapp') {
        // Check session validity before sending
        const session = await db.query.whatsappSessions.findFirst({
          where: eq(whatsappSessions.channelId, channel.id),
        });
        if (session?.sessionExpiresAt && session.sessionExpiresAt < new Date()) {
          await db
            .update(deliveryLog)
            .set({ status: 'failed', error: 'WhatsApp session expired — renew in platform connections' })
            .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channel.id)));
          continue;
        }
        const phoneNumberId = (conn.meta as Record<string, string> | null)?.['phoneNumberId'] ?? '';
        if (!phoneNumberId) throw new Error('WhatsApp phoneNumberId missing from connection meta');
        ({ messageId } = await sendWhatsAppMessage(
          encryptedToken,
          phoneNumberId,
          channel.externalId,
          payload,
          orgName
        ));
      } else if (channel.platform === 'sms') {
        const smsMeta = conn.meta as Record<string, string> | null;
        const accountSid = smsMeta?.['accountSid'] ?? '';
        const fromNumber = smsMeta?.['fromNumber'] ?? '';
        if (!accountSid || !fromNumber) throw new Error('SMS connection missing accountSid or fromNumber');
        ({ messageId } = await sendSmsMessage(accountSid, encryptedToken, fromNumber, channel.externalId, payload, orgName));
      } else if (channel.platform === 'email') {
        const emailMeta = conn.meta as Record<string, string> | null;
        const connFromEmail = emailMeta?.['fromEmail'] ?? '';
        const fromName = emailMeta?.['fromName'] ?? '';
        if (!connFromEmail) throw new Error('Email connection missing fromEmail');
        // Org's verified custom sending domain overrides the connection-level From address.
        const fromEmail =
          org?.emailDomain && org.emailDomainVerified
            ? `noreply@${org.emailDomain}`
            : connFromEmail;
        ({ messageId } = await sendEmailMessage(fromEmail, fromName, channel.externalId, payload, branding.emailFromName));
      } else if (channel.platform === 'line') {
        ({ messageId } = await sendLineMessage(encryptedToken, channel.externalId, payload, orgName));
      } else if (channel.platform === 'viber') {
        ({ messageId } = await sendViberMessage(encryptedToken, channel.externalId, payload, orgName));
      } else if (channel.platform === 'google_chat') {
        const { decryptSecret } = await import('../db/index.js');
        const webhookUrl = decryptSecret(encryptedToken);
        ({ messageId } = await sendGoogleChatMessage(webhookUrl, payload));
      } else if (channel.platform === 'mattermost') {
        const { decryptSecret } = await import('../db/index.js');
        const webhookUrl = decryptSecret(encryptedToken);
        ({ messageId } = await sendMattermostMessage(webhookUrl, payload));
      } else if (channel.platform === 'rocketchat') {
        const { decryptSecret } = await import('../db/index.js');
        const webhookUrl = decryptSecret(encryptedToken);
        ({ messageId } = await sendRocketchatMessage(webhookUrl, payload));
      } else {
        // Unsupported platform in Phase 1 — skip.
        await db
          .update(deliveryLog)
          .set({ status: 'skipped' })
          .where(
            and(
              eq(deliveryLog.announcementId, announcementId),
              eq(deliveryLog.channelId, channel.id)
            )
          );
        continue;
      }

      await db
        .update(deliveryLog)
        .set({ status: 'sent', sentAt: new Date(), messageId })
        .where(
          and(
            eq(deliveryLog.announcementId, announcementId),
            eq(deliveryLog.channelId, channel.id)
          )
        );

      // Record send in frequency log for partner-level capping
      if (channel.partnerId) {
        await db.insert(frequencyLog).values({
          orgId: announcement.orgId,
          partnerId: channel.partnerId,
          announcementId,
          sentAt: new Date(),
        });
      }
    } catch (err) {
      await db
        .update(deliveryLog)
        .set({
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
        })
        .where(
          and(
            eq(deliveryLog.announcementId, announcementId),
            eq(deliveryLog.channelId, channel.id)
          )
        );
      // Re-throw so BullMQ retries the job.
      throw err;
    }
  }

  // If all channels are live, mark the announcement as sent.
  if (env === 'live') {
    await db
      .update(announcements)
      .set({ status: 'sent', updatedAt: new Date() })
      .where(eq(announcements.id, announcementId));
  }
}
