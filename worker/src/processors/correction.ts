/**
 * correction processor — dispatches a message correction to all channels.
 * Platforms that support in-place edit (Slack, Telegram, Discord, Teams, Google Chat,
 * Mattermost, Rocket.Chat) receive an edit. All others receive a "CORRECTION: …" follow-up.
 */

import { safeFetch } from '../lib/safe-fetch.js';
import { eq, and } from 'drizzle-orm';
import { createDb, announcements, channels, deliveryLog, platformConnections, correctionLog } from '../db/index.js';
import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../db/index.js';
import { connectionToken } from '../lib/telegram-token.js';
import { sanitizeTelegramHtml, TELEGRAM_PART_LIMIT } from '../lib/telegram-text.js';
import { sendTelegramMessage } from '../senders/telegram.js';

export type CorrectionJob = {
  correctionId: string;
};

const EDIT_PLATFORMS = new Set([
  'slack',
  'telegram',
  'discord',
  'teams',
  'google-chat',
  'google_chat',
  'mattermost',
  'rocketchat',
]);

/** A message sent in several parts cannot be edited as one, so a long original or correction goes out as a new message. */
export function telegramEditable(originalSource: string, correctedSource: string): boolean {
  const fits = (text: string) => sanitizeTelegramHtml(text).length <= TELEGRAM_PART_LIMIT;
  return fits(originalSource) && fits(correctedSource);
}

const canEditInPlace = (platform: string, original: string, corrected: string) =>
  platform !== 'telegram' || telegramEditable(original, corrected);

export async function processCorrection(data: CorrectionJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { correctionId } = data;

  const correction = await db.query.correctionLog.findFirst({
    where: eq(correctionLog.id, correctionId),
  });
  if (!correction) throw new Error(`Correction ${correctionId} not found`);

  const announcement = await db.query.announcements.findFirst({
    where: eq(announcements.id, correction.announcementId),
  });
  if (!announcement) throw new Error(`Announcement ${correction.announcementId} not found`);

  const deliveryRows = await db.query.deliveryLog.findMany({
    where: and(eq(deliveryLog.announcementId, correction.announcementId), eq(deliveryLog.status, 'sent')),
  });

  let editedCount = 0;
  let followUpCount = 0;

  for (const row of deliveryRows) {
    const channel = await db.query.channels.findFirst({ where: eq(channels.id, row.channelId) });
    if (!channel) continue;

    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, channel.platformConnectionId),
    });
    if (!conn) continue;

    const connMeta = conn.meta as Record<string, unknown> | null;
    const encryptedToken = connectionToken(channel.platform, connMeta) ?? '';
    const correctionType = correction.correctionType;

    try {
      if (
        EDIT_PLATFORMS.has(channel.platform) &&
        canEditInPlace(channel.platform, announcement.source, correction.correctedSource) &&
        (correctionType === 'edit' || correctionType === 'both') &&
        row.messageId
      ) {
        await editMessage(
          {
            platform: channel.platform,
            encryptedToken,
            channelId: channel.externalId,
            messageId: row.messageId,
          },
          correction.correctedSource,
          conn.meta as Record<string, unknown>,
        );
        editedCount++;
      } else if (
        !EDIT_PLATFORMS.has(channel.platform) ||
        correctionType === 'follow_up' ||
        correctionType === 'both' ||
        !row.messageId
      ) {
        await sendFollowUp(
          channel.platform,
          encryptedToken,
          channel.externalId,
          correction.correctedSource,
          conn.meta as Record<string, unknown>,
        );
        followUpCount++;
      }
    } catch (err) {
      console.error(`Correction dispatch failed for channel ${channel.id}:`, err);
      // Continue to other channels — partial failures are acceptable
    }
  }

  await db.update(correctionLog).set({ status: 'sent' }).where(eq(correctionLog.id, correctionId));

  console.log(`Correction ${correctionId} dispatched: ${editedCount} edited, ${followUpCount} follow-ups`);
}

async function editMessage(
  target: { platform: string; encryptedToken: string; channelId: string; messageId: string },
  correctedSource: string,
  meta: Record<string, unknown>,
): Promise<void> {
  const { platform, encryptedToken, channelId, messageId } = target;
  const token = encryptedToken ? decryptSecret(encryptedToken) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');

  if (platform === 'slack') {
    const client = new WebClient(token);
    const result = await client.chat.update({ channel: channelId, ts: messageId, text: correctedSource });
    if (!result.ok) throw new Error(`Slack edit error: ${result.error}`);
  } else if (platform === 'telegram') {
    const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: channelId,
        message_id: parseInt(messageId, 10),
        text: sanitizeTelegramHtml(correctedSource),
        parse_mode: 'HTML',
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!data['ok']) throw new Error(`Telegram edit error: ${String(data['description'])}`);
  } else if (platform === 'discord') {
    const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${messageId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bot ${token}` },
      body: JSON.stringify({ content: correctedSource }),
    });
    if (!res.ok) throw new Error(`Discord edit error ${res.status}`);
  } else if (platform === 'teams') {
    if (meta['authType'] === 'oauth' && meta['teamId'] && meta['channelId']) {
      // OAuth / Graph API path: update the message via Graph API
      const accessToken = meta['accessToken'] ? decryptSecret(meta['accessToken'] as string) : token;
      const teamId = meta['teamId'] as string;
      const teamChannelId = meta['channelId'] as string;
      const res = await fetch(
        `https://graph.microsoft.com/v1.0/teams/${encodeURIComponent(teamId)}/channels/${encodeURIComponent(teamChannelId)}/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ body: { contentType: 'text', content: correctedSource } }),
        },
      );
      if (!res.ok) throw new Error(`Teams Graph API edit error ${res.status}`);
    } else {
      // Bot Framework webhook path — use the serviceUrl activity update endpoint
      const serviceUrl = (meta['serviceUrl'] as string | undefined) ?? 'https://smba.trafficmanager.net/teams/';
      const conversationId = (meta['conversationId'] as string | undefined) ?? channelId;
      const res = await safeFetch(`${serviceUrl}v3/conversations/${conversationId}/activities/${messageId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', text: correctedSource }),
      });
      if (!res.ok) throw new Error(`Teams edit error ${res.status}`);
    }
  } else if (platform === 'mattermost') {
    const serverUrl = (meta['serverUrl'] as string | undefined) ?? '';
    const res = await safeFetch(`${serverUrl}/api/v4/posts/${messageId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id: messageId, message: correctedSource }),
    });
    if (!res.ok) throw new Error(`Mattermost edit error ${res.status}`);
  } else if (platform === 'rocketchat') {
    const serverUrl = (meta['serverUrl'] as string | undefined) ?? '';
    const userId = (meta['userId'] as string | undefined) ?? '';
    const res = await safeFetch(`${serverUrl}/api/v1/chat.update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Token': token, 'X-User-Id': userId },
      body: JSON.stringify({ roomId: channelId, msgId: messageId, text: correctedSource }),
    });
    if (!res.ok) throw new Error(`Rocket.Chat edit error ${res.status}`);
  } else if (platform === 'google-chat' || platform === 'google_chat') {
    // OAuth mode: use the stored access token (may need refresh but correction is best-effort)
    const accessToken =
      meta['authType'] === 'oauth' && meta['accessToken'] ? decryptSecret(meta['accessToken'] as string) : token;
    // spaceName from meta (OAuth) or derive from the channelId
    const spaceName = (meta['spaceName'] as string | undefined) ?? `spaces/${channelId}`;
    const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages/${messageId}?updateMask=text`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ text: correctedSource }),
    });
    if (!res.ok) throw new Error(`Google Chat edit error ${res.status}`);
  }
}

async function sendFollowUp(
  platform: string,
  encryptedToken: string,
  channelId: string,
  correctedSource: string,
  meta: Record<string, unknown>,
): Promise<void> {
  const message = `CORRECTION: ${correctedSource}`;
  const token = encryptedToken ? decryptSecret(encryptedToken) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');

  if (platform === 'slack') {
    const client = new WebClient(token);
    await client.chat.postMessage({ channel: channelId, text: message, mrkdwn: true });
  } else if (platform === 'telegram') {
    await sendTelegramMessage(encryptedToken || undefined, channelId, { title: '', text: message });
  } else if (platform === 'whatsapp') {
    const phoneNumberId = (meta['phoneNumberId'] as string | undefined) ?? '';
    await fetch(`https://graph.facebook.com/v18.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: channelId, type: 'text', text: { body: message } }),
    });
  } else if (platform === 'sms') {
    const from = process.env['TWILIO_PHONE_NUMBER'] ?? '';
    const accountSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
    const authToken = process.env['TWILIO_AUTH_TOKEN'] ?? '';
    const params = new URLSearchParams({ To: channelId, From: from, Body: message });
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
  } else if (platform === 'line') {
    await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ to: channelId, messages: [{ type: 'text', text: message }] }),
    });
  } else if (platform === 'viber') {
    await fetch('https://chatapi.viber.com/pa/send_message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Viber-Auth-Token': token },
      body: JSON.stringify({ receiver: channelId, type: 'text', text: message }),
    });
  } else if (platform === 'discord') {
    await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bot ${token}` },
      body: JSON.stringify({ content: message }),
    });
  }
  // email corrections are handled via the email sender with a CORRECTION: prefix subject
}
