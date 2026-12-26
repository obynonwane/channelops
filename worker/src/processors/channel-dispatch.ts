/**
 * channel-dispatch processor — sends a single announcement to a single channel.
 * Used for local-time scheduling where each channel gets its own delayed job.
 */

import { eq, and, count, inArray, or, isNull } from 'drizzle-orm';
import {
  createDb,
  announcements,
  channels,
  variants,
  deliveryLog,
  channelHealth,
  platformConnections,
  orgs,
  spaces,
  users,
  partners,
  partnerFieldDefinitions,
  partnerCustomFields,
  whatsappSessions,
  whatsappTemplates,
  frequencyLog,
  blockList,
  announcementLangVariants,
  brandedReachSubscriptions,
  smsNumbers,
} from '../db/index.js';
import { isReadOnly, stopForPayment } from '../lib/read-only.js';
import { skipsLiveSend } from '../lib/send-guard.js';
import { orgLookFor, telegramNameLine } from '../lib/own-identity.js';
import { chosenBotProblem, connectionIdFor, lookOrOrg, ownsChannelsOf } from '../lib/via-connection.js';
import { chargeMessage, holdIfScheduled, settleFailedSend, type Charge } from '../lib/credit-spend.js';
import { recordFailedSend } from '../lib/channel-disconnect.js';
import { sendSlackMessage } from '../senders/slack.js';
import { sendTelegramMessage } from '../senders/telegram.js';
import { sentUpdate } from '../lib/send-result.js';
import { ackTokenFor } from '../lib/ack-token.js';
import { clipKeepingConfirm, withConfirmLine } from '../lib/confirm-line.js';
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
import { emitWebhookEvent } from '../lib/emit-webhook.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { webAppUrl } from '../lib/web-app-url.js';
import { connectionToken } from '../lib/telegram-token.js';
import { completesAnnouncement } from '../lib/announcement-completion.js';
import { failUnsendable } from '../lib/fail-unsendable.js';
import { trackLinks } from '../lib/link-tracking.js';

export type ChannelDispatchJob = {
  announcementId: string;
  channelId: string;
  env: string;
  manual?: boolean;
};

export async function sendWhatsAppMediaMessage(opts: {
  phoneNumberId: string;
  token: string;
  to: string;
  url: string;
}): Promise<void> {
  const { phoneNumberId, token, to, url } = opts;
  const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(url);
  try {
    await fetch(`https://graph.facebook.com/v19.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: isImage ? 'image' : 'document',
        [isImage ? 'image' : 'document']: { link: url },
      }),
    });
  } catch {
    /* Non-fatal */
  }
}

type Db = ReturnType<typeof createDb>;

async function reportFailures(
  db: Db,
  announcement: typeof announcements.$inferSelect,
  counts: { failureCount: number; total: number },
): Promise<void> {
  const { failureCount, total } = counts;
  const announcementId = announcement.id;
  const appUrl = webAppUrl();
  await emitWebhookEvent({
    event: 'announcement.delivery_failed',
    orgId: announcement.orgId,
    spaceId: announcement.spaceId,
    payload: { announcementId, failureCount, total },
  }).catch(() => {});

  // Fetch failed channel names for the notification email
  const failedRows = await db
    .select({ channelId: deliveryLog.channelId })
    .from(deliveryLog)
    .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.status, 'failed')));

  const channelNames = failedRows.map((r) => r.channelId).join(', ');
  await notifyOrgAdmins(
    announcement.orgId,
    `Delivery alert — ${announcement.title}`,
    `${failureCount} out of ${total} channels failed to deliver your announcement "${announcement.title}".\n\nFailed channels: ${channelNames}\n\nView details: ${appUrl}/announcements/${announcementId}`,
    'send_failed',
  ).catch(() => {});
}

async function countDeliveries(db: Db, announcementId: string, statuses: string[]): Promise<number> {
  const [row] = await db
    .select({ cnt: count() })
    .from(deliveryLog)
    .where(and(eq(deliveryLog.announcementId, announcementId), inArray(deliveryLog.status, statuses)));
  return row?.cnt ?? 0;
}

async function completeIfDone(
  db: Db,
  data: ChannelDispatchJob,
  announcement: typeof announcements.$inferSelect,
): Promise<void> {
  const { announcementId } = data;
  if (!completesAnnouncement(data)) return;
  if ((await countDeliveries(db, announcementId, ['pending', 'held'])) > 0) return;

  await db
    .update(announcements)
    .set({ status: 'sent', updatedAt: new Date() })
    .where(eq(announcements.id, announcementId));

  const successCount = await countDeliveries(db, announcementId, ['sent']);
  const failureCount = await countDeliveries(db, announcementId, ['failed']);
  const total = successCount + failureCount;

  await emitWebhookEvent({
    event: 'announcement.sent',
    orgId: announcement.orgId,
    spaceId: announcement.spaceId,
    payload: { announcementId, successCount, failureCount },
  }).catch(() => {});

  if (total > 0 && failureCount / total > 0.5) await reportFailures(db, announcement, { failureCount, total });
}

export async function processChannelDispatch(data: ChannelDispatchJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { announcementId, channelId, env } = data;

  const announcement = await db.query.announcements.findFirst({
    where: eq(announcements.id, announcementId),
  });
  if (!announcement) throw new Error(`Announcement ${announcementId} not found`);
  if (env === 'live' && skipsLiveSend(announcement)) return;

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

  if (org?.emergencyStopActive && env === 'live') {
    await db
      .update(deliveryLog)
      .set({ status: 'skipped', error: 'Emergency stop active' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    return;
  }

  if (isReadOnly(org?.readOnlyAt)) {
    const hold = env === 'live' && announcement.sendAt !== null;
    await stopForPayment(db, { announcementId, channelId, hold });
    if (!hold) await completeIfDone(db, data, announcement);
    return;
  }

  const orgBranding = {
    displayName: org?.displayName ?? null,
    logoUrl: org?.logoUrl ?? null,
    emailFromName: org?.emailFromName ?? null,
  };
  const orgName = org?.displayName || org?.name || process.env['APP_NAME'] || 'ChannelOps';

  const channel = await db.query.channels.findFirst({ where: eq(channels.id, channelId) });
  if (!channel || channel.env !== env) return;
  if (channel.removedAt) {
    await db
      .update(deliveryLog)
      .set({ status: 'skipped', error: 'This channel was removed' })
      .where(
        and(
          eq(deliveryLog.announcementId, announcementId),
          eq(deliveryLog.channelId, channelId),
          inArray(deliveryLog.status, ['pending', 'held']),
        ),
      );
    await completeIfDone(db, data, announcement);
    return;
  }

  const connectionId = connectionIdFor(channel, announcement.viaConnections);
  // Circuit breaker check — skip channels that have been tripped open
  const health = await db.query.channelHealth.findFirst({
    where: eq(channelHealth.channelId, channelId),
    columns: { circuitOpen: true },
  });
  if (health?.circuitOpen) {
    await db
      .update(deliveryLog)
      .set({ status: 'skipped', error: 'Channel circuit breaker open — paused until operator resets' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    return;
  }

  const variant = await db.query.variants.findFirst({
    where: and(eq(variants.announcementId, announcementId), eq(variants.platform, channel.platform)),
  });

  if (!variant) {
    await db
      .update(deliveryLog)
      .set({ status: 'skipped' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    return;
  }

  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, connectionId),
  });
  if (!conn || (connectionId !== channel.platformConnectionId && !ownsChannelsOf(conn, announcement.orgId, channel))) {
    return failUnsendable(db, announcementId, channelId, 'no-connection');
  }
  if (conn.status === 'disconnected') {
    await db
      .update(deliveryLog)
      .set({ status: 'failed', error: 'This connection was disconnected. Connect it again to send here.' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    return;
  }

  const notThere = await chosenBotProblem(db, announcement.viaConnections, channel, conn);
  if (notThere) {
    await db
      .update(deliveryLog)
      .set({ status: 'failed', error: notThere })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    await completeIfDone(db, data, announcement);
    return;
  }

  const meta = conn.meta as Record<string, unknown> | null;
  const branding = {
    ...orgBranding,
    ...(await lookOrOrg(db, {
      orgId: announcement.orgId,
      connectionId,
      spaceId: announcement.spaceId,
      org: orgLookFor(channel.platform, meta, orgBranding),
    })),
  };

  // A shared channel is read by another company, so a message must always say who it is from.
  const senderBranding = channel.isShared && !branding.displayName ? { ...branding, displayName: orgName } : branding;
  const isOAuth = meta?.['authType'] === 'oauth';
  const isSharedBot = meta?.['sharedBot'] === true; // Telegram shared-bot model
  const encryptedToken = connectionToken(channel.platform, meta);
  // OAuth and shared-bot connections have no stored token — both are valid.
  // SMS credits-path connections also have no token (they use platform-level Twilio env creds).
  if (!encryptedToken && !isOAuth && !isSharedBot && channel.platform !== 'sms')
    return failUnsendable(db, announcementId, channelId, 'no-credentials');

  // ── Variable substitution ────────────────────────────────────────────────
  const basePayload = variant.payload as { title: string; text: string };

  // Gather context for substitution
  const partner = channel.partnerId
    ? await db.query.partners.findFirst({ where: eq(partners.id, channel.partnerId) })
    : null;

  // ── Language variant selection ───────────────────────────────────────────
  let variantText = basePayload.text ?? '';
  const partnerPreferredLang = partner?.preferredLanguage;
  if (partnerPreferredLang && partnerPreferredLang !== 'en') {
    const langVariant = await db.query.announcementLangVariants.findFirst({
      where: and(
        eq(announcementLangVariants.announcementId, announcementId),
        eq(announcementLangVariants.language, partnerPreferredLang),
      ),
    });
    if (langVariant) variantText = langVariant.source;
  }
  const rawPayload = { title: basePayload.title, text: variantText };
  const space = announcement.spaceId
    ? await db.query.spaces.findFirst({ where: eq(spaces.id, announcement.spaceId) })
    : null;
  const sender = announcement.createdBy
    ? await db.query.users.findFirst({
        where: eq(users.id, announcement.createdBy),
        columns: { name: true, email: true },
      })
    : null;

  const announcementSendAt = announcement.sendAt;
  async function resolveVariables(text: string): Promise<string> {
    let resolved = text
      .replace(/\{\{partner_name\}\}/g, partner?.name ?? '')
      .replace(/\{\{org_name\}\}/g, orgName)
      .replace(/\{\{sender_name\}\}/g, sender?.name ?? sender?.email ?? '')
      .replace(/\{\{space_name\}\}/g, space?.name ?? '')
      .replace(
        /\{\{deadline\}\}/g,
        announcementSendAt
          ? new Date(announcementSendAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
          : '',
      );

    // Custom partner fields
    const remaining = [...resolved.matchAll(/\{\{([a-z0-9_]+)\}\}/g)].map((m) => m[1]);
    if (remaining.length > 0 && partner) {
      const slugList = remaining as [string, ...string[]];
      const defs = await db.query.partnerFieldDefinitions.findMany({
        where: inArray(partnerFieldDefinitions.slug, slugList),
      });
      if (defs.length > 0) {
        const fieldValues = await db.query.partnerCustomFields.findMany({
          where: and(
            eq(partnerCustomFields.partnerId, partner.id),
            inArray(
              partnerCustomFields.fieldDefId,
              defs.map((d) => d.id),
            ),
          ),
        });
        for (const def of defs) {
          const fv = fieldValues.find((fv) => fv.fieldDefId === def.id);
          resolved = resolved.replace(new RegExp(`\\{\\{${def.slug}\\}\\}`, 'g'), fv?.value ?? '');
        }
      }
    }
    return resolved;
  }

  const attachmentUrls: string[] = Array.isArray(announcement.attachmentUrls) ? announcement.attachmentUrls : [];

  const trackedText = announcement.trackLinks
    ? await trackLinks(db, { announcementId, channelId, partnerId: channel.partnerId }, rawPayload.text ?? '')
    : (rawPayload.text ?? '');
  const ackToken = await ackTokenFor(db, announcement, announcementId, channel.partnerId, channel.id);
  const payload = {
    title: await resolveVariables(rawPayload.title ?? ''),
    text: withConfirmLine(channel.platform, await resolveVariables(trackedText), ackToken),
    attachmentUrls,
  };

  // Fetch branded reach subscription once — non-critical, fall back gracefully on error
  let orgBrandedReach: {
    isActive: boolean;
    alphaSenderId: string | null;
    alphaSenderApproved: boolean;
    showLogoInEmail: boolean;
    showBrandInEmail: boolean;
    customEmailFooter: string | null;
  } | null = null;
  try {
    orgBrandedReach =
      (await db.query.brandedReachSubscriptions.findFirst({
        where: and(
          eq(brandedReachSubscriptions.orgId, announcement.orgId),
          eq(brandedReachSubscriptions.isActive, true),
        ),
        columns: {
          isActive: true,
          alphaSenderId: true,
          alphaSenderApproved: true,
          showLogoInEmail: true,
          showBrandInEmail: true,
          customEmailFooter: true,
        },
      })) ?? null;
  } catch {
    // Non-critical — proceed without branded reach features
  }

  let charge: Charge | null = null;
  const pay = (ownAccount = false) =>
    chargeMessage(db, {
      send: announcement,
      platform: channel.platform,
      externalId: channel.externalId,
      ownAccount,
      category: channel.platform === 'viber' ? variant.viberCategory : variant.waCategory,
      reference: `send:${announcementId}:${channelId}${env === 'test' ? `:${Date.now()}` : ''}`,
    });

  try {
    let messageId = '';
    let note: string | undefined;
    let messageIds: string[] | undefined;

    // WhatsApp and SMS pay later: some of their branches end the send without calling the provider.
    if (channel.platform !== 'whatsapp' && channel.platform !== 'sms') charge = await pay();

    if (channel.platform === 'slack') {
      ({ messageId, note } = await sendSlackMessage(encryptedToken ?? '', channel.externalId, payload, senderBranding, {
        ackToken,
      }));
    } else if (channel.platform === 'telegram') {
      const nameLine = telegramNameLine(meta, channel.isShared, senderBranding.displayName);
      const sent = await sendTelegramMessage(
        encryptedToken ?? '',
        channel.externalId,
        payload,
        { ...senderBranding, displayName: nameLine },
        { ackToken },
      );
      ({ messageId, note, messageIds } = sent);
    } else if (channel.platform === 'discord') {
      ({ messageId } = await sendDiscordMessage(encryptedToken ?? '', channel.externalId, payload));
    } else if (channel.platform === 'teams') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendTeamsMessage(encryptedToken ? decryptSecret(encryptedToken) : '', payload, branding, {
        ...(meta != null ? { meta } : {}),
        decryptFn: decryptSecret,
        updateMetaFn: async (updates) => {
          await db.update(platformConnections).set({ meta: updates }).where(eq(platformConnections.id, conn.id));
        },
      }));
    } else if (channel.platform === 'whatsapp') {
      const phoneNumberId = String(meta?.['phoneNumberId'] ?? '');
      if (!phoneNumberId) throw new Error('WhatsApp phoneNumberId missing');

      const session = await db.query.whatsappSessions.findFirst({
        where: eq(whatsappSessions.channelId, channel.id),
      });
      const windowOpen = session?.sessionExpiresAt && session.sessionExpiresAt > new Date();

      if (!windowOpen) {
        // Session window closed — must use an approved template
        const approvedTemplate = await db.query.whatsappTemplates.findFirst({
          where: and(eq(whatsappTemplates.orgId, announcement.orgId), eq(whatsappTemplates.status, 'APPROVED')),
        });
        if (!approvedTemplate) {
          await db
            .update(deliveryLog)
            .set({
              status: 'failed',
              error:
                'WhatsApp 24h session window closed and no approved template available. Submit a template in Settings → WhatsApp Templates.',
            })
            .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
          return;
        }
        charge = await pay();
        const res = await fetch(`https://graph.facebook.com/v19.0/${phoneNumberId}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${encryptedToken ?? ''}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: channel.externalId,
            type: 'template',
            template: {
              name: approvedTemplate.templateName,
              language: { code: approvedTemplate.language },
              components: [{ type: 'body', parameters: [{ type: 'text', text: payload.text }] }],
            },
          }),
        });
        const json = (await res.json()) as { messages?: Array<{ id: string }> };
        messageId = json.messages?.[0]?.id ?? '';
      } else {
        charge = await pay();
        ({ messageId } = await sendWhatsAppMessage(
          encryptedToken ?? '',
          phoneNumberId,
          channel.externalId,
          payload,
          orgName,
        ));
        // PRD §8.7: send first attachment as media message (image or document)
        if (attachmentUrls[0]) {
          await sendWhatsAppMediaMessage({
            phoneNumberId,
            token: encryptedToken ?? '',
            to: channel.externalId,
            url: attachmentUrls[0],
          });
        }
      }
    } else if (channel.platform === 'sms') {
      const accountSid = String(meta?.['accountSid'] ?? '');
      const fromNumber = String(meta?.['fromNumber'] ?? '');

      // Suppression check (shared by both paths)
      const suppressed = await db.query.blockList.findFirst({
        where: and(
          eq(blockList.orgId, announcement.orgId),
          eq(blockList.identifier, channel.externalId),
          or(eq(blockList.platform, 'sms'), isNull(blockList.platform)),
        ),
      });
      if (suppressed) {
        await db
          .update(deliveryLog)
          .set({ status: 'skipped', error: `Suppressed: ${suppressed.reason ?? 'manual'}` })
          .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
        return;
      }

      if (accountSid && fromNumber) {
        charge = await pay(true);
        // BYOK path — customer provided their own Twilio credentials
        const alphaSenderId = orgBrandedReach?.alphaSenderApproved ? (orgBrandedReach.alphaSenderId ?? null) : null;
        ({ messageId } = await sendSmsMessage(
          { accountSid, encryptedAuthToken: encryptedToken ?? '', fromNumber },
          channel.externalId,
          payload,
          { orgName, alphaSenderId },
        ));
      } else {
        // Credits path — ChannelOps-managed Twilio + dedicated number
        const smsNum = await db.query.smsNumbers.findFirst({
          where: and(eq(smsNumbers.orgId, announcement.orgId), eq(smsNumbers.status, 'active')),
        });
        if (!smsNum) throw new Error('No active SMS number. Activate SMS in Settings → SMS.');

        charge = await pay(false);

        const platformSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
        const platformToken = process.env['TWILIO_AUTH_TOKEN'] ?? '';
        const alphaSenderId = orgBrandedReach?.alphaSenderApproved ? (orgBrandedReach.alphaSenderId ?? null) : null;
        const prefix = orgName ? `[${orgName}] ` : '';
        const attachmentText =
          payload.attachmentUrls && payload.attachmentUrls.length > 0
            ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
            : '';
        const smsBody = clipKeepingConfirm(
          prefix + [payload.title, payload.text].filter(Boolean).join('\n\n') + attachmentText,
          1600,
        );
        const isUSNumber = channel.externalId.startsWith('+1');
        const from = !isUSNumber && alphaSenderId ? alphaSenderId : smsNum.phoneNumber;
        const creds = Buffer.from(`${platformSid}:${platformToken}`).toString('base64');

        const smsRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${platformSid}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ From: from, To: channel.externalId, Body: smsBody }).toString(),
        });
        if (!smsRes.ok) {
          const errData = (await smsRes.json().catch(() => ({}))) as Record<string, unknown>;
          throw new Error(`Twilio SMS error ${smsRes.status}: ${String(errData['message'] ?? smsRes.statusText)}`);
        }
        const smsData = (await smsRes.json()) as Record<string, unknown>;
        messageId = String(smsData['sid'] ?? '');
      }
    } else if (channel.platform === 'email') {
      const connFromEmail = String(meta?.['fromEmail'] ?? '');
      const fromName = String(meta?.['fromName'] ?? '');
      if (!connFromEmail) throw new Error('Email missing fromEmail');
      const fromEmail = org?.emailDomain && org.emailDomainVerified ? `noreply@${org.emailDomain}` : connFromEmail;
      ({ messageId } = await sendEmailMessage(fromEmail, fromName, channel.externalId, payload, {
        orgFromName: branding.emailFromName,
        orgId: announcement.orgId,
        branding,
        brandedReach: orgBrandedReach,
        ackToken,
      }));
    } else if (channel.platform === 'line') {
      ({ messageId } = await sendLineMessage(encryptedToken ?? '', channel.externalId, payload, orgName));
    } else if (channel.platform === 'viber') {
      ({ messageId } = await sendViberMessage(encryptedToken ?? '', channel.externalId, payload, orgName));
    } else if (channel.platform === 'google_chat') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendGoogleChatMessage(encryptedToken ? decryptSecret(encryptedToken) : '', payload, {
        ...(meta != null ? { meta } : {}),
        decryptFn: decryptSecret,
        updateMetaFn: async (updates) => {
          await db.update(platformConnections).set({ meta: updates }).where(eq(platformConnections.id, conn.id));
        },
      }));
    } else if (channel.platform === 'mattermost') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendMattermostMessage(decryptSecret(encryptedToken ?? ''), payload, {
        serverUrl: String(meta?.['serverUrl'] ?? ''),
        channelId: channel.externalId,
      }));
    } else if (channel.platform === 'rocketchat') {
      const { decryptSecret } = await import('../db/index.js');
      ({ messageId } = await sendRocketchatMessage(decryptSecret(encryptedToken ?? ''), payload, {
        serverUrl: String(meta?.['serverUrl'] ?? ''),
        channelId: channel.externalId,
        userId: String(meta?.['userId'] ?? ''),
      }));
    } else {
      await db
        .update(deliveryLog)
        .set({ status: 'skipped' })
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
      return;
    }

    // The provider has accepted the message: a failed write below must not refund it.
    charge = null;

    await db
      .update(deliveryLog)
      .set(sentUpdate(messageId, note, messageIds))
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
    const hold = holdIfScheduled(announcement, env);
    if (!(await settleFailedSend(db, charge, err, { announcementId, channelId, hold }))) {
      await recordFailedSend(db, channel, announcementId, err);
      throw err;
    }
  }

  await completeIfDone(db, data, announcement);
}
