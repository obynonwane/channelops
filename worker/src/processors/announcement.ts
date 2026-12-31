/**
 * Announcement processor — runs inside BullMQ worker.
 * Reads variants from DB, fans out to channels, updates delivery_log.
 */

import { skipsLiveSend } from '../lib/send-guard.js';
import { channelsToSendTo } from '../lib/announcement-recipients.js';
import { eq, and, isNull, sql } from 'drizzle-orm';
import { senderFor } from '../lib/email-sender-lookup.js';
import {
  createDb,
  announcements,
  channels,
  channelSpaceAssignments,
  variants,
  deliveryLog,
  platformConnections,
  orgs,
  users,
  whatsappSessions,
  frequencyLog,
  partners,
  announcementAcks,
  spaces,
  orgEmailDomains,
} from '../db/index.js';
import type { Db } from '../db/client.js';
import { channelDispatchQueue } from '../queues/index.js';
import { getSystemSetting } from '../db/index.js';

function getDelayToTargetHour(timezone: string, now: Date, targetHour: number): number {
  try {
    const hour = parseInt(
      new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hour12: false }).format(now),
    );
    const hoursUntil = hour < targetHour ? targetHour - hour : 24 - hour + targetHour;
    return hoursUntil * 60 * 60 * 1000;
  } catch {
    return 0;
  }
}
import type { DispatchJob } from './types.js';
import { sendEmail } from '../services/mailer.js';
import { deliveryFailureSummaryEmail } from '../services/email-templates.js';
import { recordFailedSend } from '../lib/channel-disconnect.js';
import { orgLookFor, withTelegramNameLine } from '../lib/own-identity.js';
import { lookOrOrg } from '../lib/via-connection.js';
import { failUnsendable } from '../lib/fail-unsendable.js';
import { blockedEntry, recordSuppressed } from '../lib/suppression.js';
import { sendSlackMessage } from '../senders/slack.js';
import { sendTelegramMessage } from '../senders/telegram.js';
import { ackTokenFor } from '../lib/ack-token.js';
import { withConfirmLine } from '../lib/confirm-line.js';
import { sendDiscordMessage } from '../senders/discord.js';
import { sendWhatsAppMessage } from '../senders/whatsapp.js';
import { sendTeamsMessage } from '../senders/teams.js';
import { sendSmsMessage } from '../senders/sms.js';
import { sendEmailMessage } from '../senders/email.js';
import { withEmailLimit } from '../lib/email-limit.js';
import { replyAddressFor } from '../lib/reply-address.js';
import { loadFiller } from '../lib/fill-context.js';
import { sendLineMessage } from '../senders/line.js';
import { sendViberMessage } from '../senders/viber.js';
import { sendGoogleChatMessage } from '../senders/google-chat.js';
import { sendMattermostMessage } from '../senders/mattermost.js';
import { sendRocketchatMessage } from '../senders/rocketchat.js';
import { webAppUrl } from '../lib/web-app-url.js';
import { trackLinks } from '../lib/link-tracking.js';
import { telegramBotToken } from '../lib/telegram-token.js';
import { sentUpdate } from '../lib/send-result.js';
import { isReadOnly, stopForPayment } from '../lib/read-only.js';
import { releaseHolds } from '../lib/credit-holds.js';
import { chargeMessage, holdIfScheduled, settleFailedSend, type Charge } from '../lib/credit-spend.js';

export type { DispatchJob };

export async function handleExpiredWhatsAppSession(
  db: Db,
  ctx: {
    session: typeof whatsappSessions.$inferSelect;
    conn: typeof platformConnections.$inferSelect;
    channel: typeof channels.$inferSelect;
    payload: { title: string };
    encryptedToken: string;
    announcementId: string;
  },
): Promise<void> {
  const { session, conn, channel, payload, encryptedToken, announcementId } = ctx;
  const logRow = and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channel.id));
  if (!session.fallbackTemplateId) {
    await db
      .update(deliveryLog)
      .set({ status: 'failed', error: 'WhatsApp session expired — renew in platform connections' })
      .where(logRow);
    return;
  }
  const phoneNumberId = (conn.meta as Record<string, string> | null)?.['phoneNumberId'] ?? '';
  const res = await fetch(`https://graph.facebook.com/v18.0/${phoneNumberId}/messages`, {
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
  });
  if (!res.ok) throw new Error(`WhatsApp template fallback failed: ${await res.text()}`);
  const json = (await res.json()) as { messages?: Array<{ id: string }> };
  const messageId = json.messages?.[0]?.id ?? '';
  await db
    .update(deliveryLog)
    .set({ status: 'sent', sentAt: new Date(), messageId, error: 'Fallback template used (session expired)' })
    .where(logRow);
}

export async function processAnnouncement(data: DispatchJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { announcementId, env } = data;

  // Load announcement.
  const announcement = await db.query.announcements.findFirst({
    where: eq(announcements.id, announcementId),
  });
  if (!announcement) throw new Error(`Announcement ${announcementId} not found`);
  if (env === 'live' && skipsLiveSend(announcement)) return;

  // Load org branding (display name, logo, email from-name) + safety flags.
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, announcement.orgId),
    columns: {
      name: true,
      displayName: true,
      logoUrl: true,
      emailFromName: true,
      emailDomain: true,
      emailDomainVerified: true,
      emergencyStopActive: true,
      readOnlyAt: true,
    },
  });

  // Abort live sends immediately if emergency stop is active.
  if (org?.emergencyStopActive && env === 'live') {
    await db
      .update(announcements)
      .set({ status: 'scheduled', updatedAt: new Date() })
      .where(eq(announcements.id, announcementId));
    throw new Error('Emergency stop is active — send aborted');
  }

  if (isReadOnly(org?.readOnlyAt)) {
    const hold = env === 'live' && announcement.sendAt !== null;
    await stopForPayment(db, { announcementId, hold });
    if (!hold && env === 'live') {
      await db
        .update(announcements)
        .set({ status: 'sent', updatedAt: new Date() })
        .where(eq(announcements.id, announcementId));
    }
    return;
  }

  if (env === 'live') {
    const claimed = await db
      .update(announcements)
      .set({ status: 'sending', updatedAt: new Date() })
      .where(and(eq(announcements.id, announcementId), eq(announcements.status, 'scheduled')))
      .returning({ id: announcements.id });
    if (claimed.length === 0 && announcement.status === 'scheduled') return;
    await releaseHolds(db, announcementId);
  }

  const branding = {
    displayName: org?.displayName ?? null,
    logoUrl: org?.logoUrl ?? null,
    emailFromName: org?.emailFromName ?? null,
  };
  // Effective sender name: custom display name (Growth+) or registered org name.
  const orgName = org?.displayName || org?.name || process.env['APP_NAME'] || 'ChannelOps';

  // Load space email sender config + org primary domain (used in email dispatch below).
  const space = await db.query.spaces.findFirst({
    where: eq(spaces.id, announcement.spaceId),
    columns: { emailDomainId: true, emailFromAddress: true, emailFromName: true },
  });

  const orgPrimaryDomain = await db.query.orgEmailDomains.findFirst({
    where: and(eq(orgEmailDomains.orgId, announcement.orgId), eq(orgEmailDomains.isPrimary, true)),
  });

  // Get channels for this space + env.
  const assignments = await db.query.channelSpaceAssignments.findMany({
    where: eq(channelSpaceAssignments.spaceId, announcement.spaceId),
  });

  const channelIds = assignments.map((a) => a.channelId);
  if (channelIds.length === 0) return;

  const targetChannels = await db.query.channels.findMany({
    where: and(
      // Only channels matching the env (live or test).
      eq(channels.env, env),
      isNull(channels.removedAt),
    ),
  });

  const storedRows =
    env === 'live'
      ? await db
          .select({ channelId: deliveryLog.channelId })
          .from(deliveryLog)
          .where(eq(deliveryLog.announcementId, announcementId))
      : [];
  const filteredChannels = channelsToSendTo(
    targetChannels.filter((ch) => channelIds.includes(ch.id)),
    env,
    storedRows.map((r) => r.channelId),
  );

  // Local-time scheduling: fan out to per-channel delayed jobs instead of sending now.
  if (announcement.localTimeSend && env === 'live') {
    const now = new Date();
    const sendHourStr = await getSystemSetting('local_time_send_hour');
    const sendHour = parseInt(sendHourStr, 10);
    const targetHour = Number.isFinite(sendHour) && sendHour >= 0 && sendHour <= 23 ? sendHour : 9;
    for (const channel of filteredChannels) {
      const partner = channel.partnerId
        ? await db.query.partners.findFirst({ where: eq(partners.id, channel.partnerId), columns: { timezone: true } })
        : null;
      const tz = partner?.timezone ?? 'UTC';
      const delay = getDelayToTargetHour(tz, now, targetHour);
      await channelDispatchQueue.add('channel-dispatch', { announcementId, channelId: channel.id, env }, { delay });
    }
    await db
      .update(announcements)
      .set({ status: 'sending', updatedAt: now })
      .where(eq(announcements.id, announcementId));
    return;
  }

  const fill = await loadFiller(db, {
    announcement: {
      spaceId: announcement.spaceId,
      createdBy: announcement.createdBy,
      sendAt: announcement.sendAt,
      mergeFields: announcement.mergeFields,
    },
    orgName,
    channels: filteredChannels,
  });

  // Process each channel.
  for (const channel of filteredChannels) {
    // Find variant for this channel's platform.
    const variant = await db.query.variants.findFirst({
      where: and(eq(variants.announcementId, announcementId), eq(variants.platform, channel.platform)),
    });

    if (!variant) {
      // No variant for this platform — mark skipped.
      await db
        .update(deliveryLog)
        .set({ status: 'skipped' })
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channel.id)));
      continue;
    }

    if (channel.platform === 'email' || channel.platform === 'sms') {
      const suppressed = await blockedEntry(db, announcement.orgId, channel.externalId, channel.platform);
      if (suppressed) {
        await recordSuppressed(db, { announcementId, channelId: channel.id }, suppressed.reason);
        continue;
      }
    }

    // Get the platform connection for the token.
    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, channel.platformConnectionId),
    });
    if (!conn) {
      await failUnsendable(db, announcementId, channel.id, 'no-connection');
      continue;
    }

    const meta = conn.meta as Record<string, unknown> | null;
    const look = ['slack', 'telegram'].includes(channel.platform)
      ? await lookOrOrg(db, {
          orgId: announcement.orgId,
          connectionId: conn.id,
          spaceId: announcement.spaceId,
          org: orgLookFor(channel.platform, meta, branding),
        })
      : branding;
    // Discord webhook-mode connections store the secret in webhookUrl, not token.
    const isDiscordWebhook = channel.platform === 'discord' && !!meta?.['webhookUrl'] && !meta?.['token'];
    const encryptedToken = isDiscordWebhook
      ? String(meta?.['webhookUrl'] ?? '')
      : channel.platform === 'telegram'
        ? (telegramBotToken(meta) ?? '')
        : String(meta?.['token'] ?? '');
    // Teams and Google Chat OAuth connections store tokens in meta.accessToken/refreshToken,
    // not meta.token — skip the token guard for them so they reach the OAuth dispatch path.
    // The Telegram shared bot stores no token either; the sender uses the server's TELEGRAM_BOT_TOKEN.
    const isOAuthConnection =
      (channel.platform === 'teams' || channel.platform === 'google_chat') && meta?.['authType'] === 'oauth';
    const isSharedTelegramBot = channel.platform === 'telegram' && meta?.['sharedBot'] === true;
    const sendsWithoutToken = channel.platform === 'email' && Boolean(meta?.['fromEmail']);
    if (!encryptedToken && !isOAuthConnection && !isSharedTelegramBot && !sendsWithoutToken) {
      // SMS credits-path channels have no stored token — hand off to channel-dispatch
      // where the credits check and platform Twilio send happen.
      if (channel.platform === 'sms') {
        await channelDispatchQueue.add('channel-dispatch', { announcementId, channelId: channel.id, env });
      } else {
        await failUnsendable(db, announcementId, channel.id, 'no-credentials');
      }
      continue;
    }

    const rawPayload = variant.payload as { title: string; text: string; subject?: string };

    const trackedText = announcement.trackLinks
      ? await trackLinks(db, { announcementId, channelId: channel.id, partnerId: channel.partnerId }, rawPayload.text)
      : rawPayload.text;

    const ackToken = await ackTokenFor(db, announcement, announcementId, channel.partnerId, channel.id);
    const payload = {
      ...rawPayload,
      title: fill(rawPayload.title ?? '', channel),
      text: withConfirmLine(channel.platform, fill(trackedText, channel), ackToken),
      requestAck: ackToken !== null,
      confirmToken: ackToken,
      ...(rawPayload.subject != null && { subject: fill(rawPayload.subject, channel) }),
    };

    let charge: Charge | null = null;
    const pay = () =>
      chargeMessage(db, {
        send: announcement,
        platform: channel.platform,
        externalId: channel.externalId,
        category: channel.platform === 'viber' ? variant.viberCategory : variant.waCategory,
        reference: `send:${announcementId}:${channel.id}${env === 'test' ? `:${Date.now()}` : ''}`,
      });

    try {
      let messageId = '';
      let note: string | undefined;
      let messageIds: string[] | undefined;

      // WhatsApp pays after its session check, because an expired session ends the send without calling the provider.
      if (channel.platform !== 'whatsapp' && channel.platform !== 'email') charge = await pay();

      if (channel.platform === 'slack') {
        ({ messageId, note } = await sendSlackMessage(encryptedToken, channel.externalId, payload, look, {
          ackToken,
        }));
      } else if (channel.platform === 'telegram') {
        ({ messageId, note, messageIds } = await sendTelegramMessage(
          encryptedToken,
          channel.externalId,
          payload,
          withTelegramNameLine('telegram', look, meta, channel.isShared),
          {
            ackToken,
          },
        ));
      } else if (channel.platform === 'discord') {
        ({ messageId } = await sendDiscordMessage(encryptedToken, channel.externalId, {
          ...payload,
          ...(isDiscordWebhook && { isWebhookMode: true }),
        }));
      } else if (channel.platform === 'teams') {
        const { decryptSecret } = await import('../db/index.js');
        if (meta?.['authType'] === 'oauth') {
          ({ messageId } = await sendTeamsMessage('', payload, branding, {
            meta: meta as Record<string, unknown>,
            decryptFn: decryptSecret,
            updateMetaFn: async (updates: Record<string, unknown>) => {
              await db.update(platformConnections).set({ meta: updates }).where(eq(platformConnections.id, conn.id));
            },
          }));
        } else {
          const webhookUrl = decryptSecret(encryptedToken);
          ({ messageId } = await sendTeamsMessage(webhookUrl, payload, branding));
        }
      } else if (channel.platform === 'whatsapp') {
        // Check session validity before sending
        const session = await db.query.whatsappSessions.findFirst({
          where: eq(whatsappSessions.channelId, channel.id),
        });
        if (session?.sessionExpiresAt && session.sessionExpiresAt < new Date()) {
          await handleExpiredWhatsAppSession(db, { session, conn, channel, payload, encryptedToken, announcementId });
          continue;
        }
        const phoneNumberId = (conn.meta as Record<string, string> | null)?.['phoneNumberId'] ?? '';
        if (!phoneNumberId) throw new Error('WhatsApp phoneNumberId missing from connection meta');
        charge = await pay();
        ({ messageId } = await sendWhatsAppMessage(
          encryptedToken,
          phoneNumberId,
          channel.externalId,
          payload,
          orgName,
        ));
      } else if (channel.platform === 'sms') {
        const smsMeta = conn.meta as Record<string, string> | null;
        const accountSid = smsMeta?.['accountSid'] ?? '';
        const fromNumber = smsMeta?.['fromNumber'] ?? '';
        if (!accountSid || !fromNumber) throw new Error('SMS connection missing accountSid or fromNumber');
        ({ messageId } = await sendSmsMessage(
          { accountSid, encryptedAuthToken: encryptedToken, fromNumber },
          channel.externalId,
          payload,
          { orgName },
        ));
      } else if (channel.platform === 'email') {
        // Resolve sender: announcement override → space config → org primary domain → connection fallback
        const emailMeta = conn.meta as Record<string, string> | null;
        const connFromEmail = emailMeta?.['fromEmail'] ?? '';
        const connFromName = emailMeta?.['fromName'] ?? '';
        if (!connFromEmail) throw new Error('Email connection missing fromEmail');

        const { fromEmail, fromName, provider } = await senderFor(
          db,
          announcement,
          { space, primary: orgPrimaryDomain },
          { fromEmail: connFromEmail, fromName: connFromName },
        );

        const replyTo = await replyAddressFor(db, {
          orgId: announcement.orgId,
          spaceId: announcement.spaceId,
          announcementId,
          channelId: channel.id,
          recipient: channel.externalId,
          monitor: channel.monitor,
          fromEmail,
        });
        ({ messageId, note } = await withEmailLimit(db, { orgId: announcement.orgId, fromEmail, env }, async () => {
          charge = await pay();
          return sendEmailMessage(
            fromEmail,
            fromName,
            channel.externalId,
            {
              ...payload,
              ...(announcement.emailSubject != null && { subject: fill(announcement.emailSubject, channel) }),
            },
            { orgFromName: branding.emailFromName, orgId: announcement.orgId, branding, ackToken, provider, replyTo },
          );
        }));
      } else if (channel.platform === 'line') {
        ({ messageId } = await sendLineMessage(encryptedToken, channel.externalId, payload, orgName));
      } else if (channel.platform === 'viber') {
        ({ messageId } = await sendViberMessage(encryptedToken, channel.externalId, payload, orgName));
      } else if (channel.platform === 'google_chat') {
        const { decryptSecret } = await import('../db/index.js');
        if (meta?.['authType'] === 'oauth') {
          ({ messageId } = await sendGoogleChatMessage('', payload, {
            meta: meta as Record<string, unknown>,
            decryptFn: decryptSecret,
            updateMetaFn: async (updates: Record<string, unknown>) => {
              await db.update(platformConnections).set({ meta: updates }).where(eq(platformConnections.id, conn.id));
            },
          }));
        } else {
          const webhookUrl = decryptSecret(encryptedToken);
          ({ messageId } = await sendGoogleChatMessage(webhookUrl, payload));
        }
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
          .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channel.id)));
        continue;
      }

      // The provider has accepted the message: a failed write below must not refund it.
      charge = null;

      await db
        .update(deliveryLog)
        .set(sentUpdate(messageId, note, messageIds))
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channel.id)));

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
      const hold = holdIfScheduled(announcement, env);
      if (await settleFailedSend(db, charge, err, { announcementId, channelId: channel.id, hold })) continue;
      if (await recordFailedSend(db, channel, announcementId, err)) continue;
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

    // Delivery failure summary — notify the sender if any channels failed permanently.
    const [failRow, totalRow] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(deliveryLog)
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.status, 'failed'))),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(deliveryLog)
        .where(eq(deliveryLog.announcementId, announcementId)),
    ]);
    const failedCount = Number(failRow[0]?.n ?? 0);
    const totalCount = Number(totalRow[0]?.n ?? 0);

    if (failedCount > 0 && totalCount > 0) {
      const sender = await db.query.users
        .findFirst({
          where: eq(users.id, announcement.createdBy),
          columns: { email: true, name: true },
        })
        .catch(() => null);
      if (sender?.email) {
        const appUrl = webAppUrl();
        const appName = process.env['APP_NAME'] ?? 'ChannelOps';
        const logoUrl = process.env['APP_LOGO_URL'] ?? '';
        sendEmail({
          to: sender.email,
          subject: `Delivery failures — "${announcement.title}"`,
          html: deliveryFailureSummaryEmail({
            submitterName: sender.name,
            announcementTitle: announcement.title,
            failedCount,
            totalCount,
            dashboardUrl: `${appUrl}/announcements/${announcementId}`,
            appName,
            ...(logoUrl && { logoUrl }),
          }),
          text: `Hi ${sender.name},\n\n${failedCount} of ${totalCount} channels failed to receive "${announcement.title}". Open the dashboard to review and retry.`,
        }).catch((err) => console.error('[announcement] delivery failure email failed:', err));
      }
    }
  }
}
