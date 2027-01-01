/**
 * correction processor — dispatches a message correction to all channels.
 * Platforms that support in-place edit (Slack, Telegram, Discord, Teams, Google Chat,
 * Mattermost, Rocket.Chat) receive an edit. All others receive a "CORRECTION: …" follow-up.
 */

import { safeFetch } from '../lib/safe-fetch.js';
import { eq, and } from 'drizzle-orm';
import {
  createDb,
  announcements,
  channels,
  deliveryLog,
  orgs,
  platformConnections,
  variants,
  correctionLog,
} from '../db/index.js';
import { WebClient } from '@slack/web-api';
import { decryptSecret } from '../db/index.js';
import { orgIsReadOnly, READ_ONLY_FAILED_REASON } from '../lib/read-only.js';
import { connectionToken } from '../lib/telegram-token.js';
import { ackStateFor } from '../lib/ack-token.js';
import { confirmBlocks } from '../senders/slack.js';
import {
  buttonAfterCorrection,
  editTargets,
  editTelegramParts,
  PartialEditError,
  type ReplyMarkup,
} from '../lib/telegram-edit.js';
import { telegramNameLine } from '../lib/own-identity.js';
import { sanitizeTelegramHtml, telegramHeading } from '../lib/telegram-text.js';
import { sendTelegramMessage } from '../senders/telegram.js';
import { editDiscordMessage, sendDiscordMessage } from '../senders/discord.js';
import { noteDeadChannel } from '../lib/channel-disconnect.js';
import { toDiscord, toSlack, toTelegram } from '../lib/correction-format.js';
import { withTitle } from '../lib/title-line.js';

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

export { telegramEditable } from '../lib/telegram-edit.js';

type Db = ReturnType<typeof createDb>;

type CorrectionTarget = {
  announcement: { title: string; source: string; requestAck: boolean };
  correction: {
    announcementId: string;
    correctedSource: string;
    correctedTitle: string | null;
    correctionType: string;
  };
  channel: { id: string; platform: string; externalId: string; partnerId: string | null; isShared: boolean };
  conn: { meta: unknown };
  row: { messageId: string | null; messageIds: string[] | null };
  /** The heading the message went out with, or null when it cannot be rebuilt (the title had per-partner variables). */
  heading: (meta: Record<string, unknown> | null, channelIsShared: boolean, title?: string) => Promise<string | null>;
};

/** For a Telegram delivery: which messages to edit and what the button shows after, or null when a new message is sent instead. */
async function telegramEdit(
  db: Db,
  target: CorrectionTarget,
): Promise<{ ids: string[]; markup: ReplyMarkup | undefined; text: string } | null> {
  const { announcement, correction, channel, row } = target;
  if (channel.platform !== 'telegram') return null;
  const meta = target.conn.meta as Record<string, unknown> | null;
  const heading = await target.heading(meta, target.channel.isShared);
  if (heading === null) return null;
  const newHeading = correction.correctedTitle
    ? await target.heading(meta, target.channel.isShared, correction.correctedTitle)
    : heading;
  const text = (newHeading ?? heading) + sanitizeTelegramHtml(toTelegram(correction.correctedSource));
  const ids = editTargets(row.messageIds, row.messageId, heading + toTelegram(announcement.source), text);
  if (!ids) return null;
  const state = await ackStateFor(db, announcement, correction.announcementId, channel.partnerId, channel.id);
  return { ids, markup: buttonAfterCorrection(state), text };
}

/** Edits the delivered message in place when it can, otherwise sends the correction as a new message. */
async function correctChannel(db: Db, target: CorrectionTarget): Promise<'edited' | 'follow_up' | 'none'> {
  const { correction, channel, conn, row } = target;
  const meta = conn.meta as Record<string, unknown>;
  const encryptedToken = connectionToken(channel.platform, meta) ?? '';
  const type = correction.correctionType;
  const wantsEdit = type === 'edit' || type === 'both';
  const telegram = wantsEdit ? await telegramEdit(db, target) : null;
  const slackAck =
    wantsEdit && channel.platform === 'slack'
      ? await ackStateFor(db, target.announcement, correction.announcementId, channel.partnerId, channel.id)
      : null;
  const canEdit = EDIT_PLATFORMS.has(channel.platform) && (channel.platform !== 'telegram' || telegram !== null);

  let halfEdited = false;
  if (canEdit && wantsEdit && row.messageId) {
    const edit = {
      platform: channel.platform,
      encryptedToken,
      channelId: channel.externalId,
      messageId: row.messageId,
    };
    try {
      const sent = target.announcement.title;
      const title = correction.correctedTitle ?? (sent.includes('{{') ? '' : sent);
      await editMessage({ ...edit, telegram, slackAck }, correction.correctedSource, meta, {
        title,
        changed: correction.correctedTitle,
      });
      return 'edited';
    } catch (err) {
      if (!(err instanceof PartialEditError)) throw err;
      console.error(`Correction left channel ${channel.id} half edited; sending it as a new message:`, err);
      halfEdited = true;
    }
  }
  const editOnlyAndCannotEdit = type === 'edit' && !EDIT_PLATFORMS.has(channel.platform);
  const sendsNew = halfEdited || !editOnlyAndCannotEdit;
  if (!sendsNew) return 'none';
  await sendFollowUp({
    platform: channel.platform,
    encryptedToken,
    channelId: channel.externalId,
    correctedSource: correction.correctedSource,
    meta,
    title: correction.correctedTitle,
  });
  return 'follow_up';
}

type SentHeading = { title: string; orgName: string | null | undefined };

/** What a Telegram message's heading was built from, or null when it cannot be rebuilt (the title had per-partner variables). */
async function headingSource(db: Db, announcement: { id: string; orgId: string }): Promise<SentHeading | null> {
  const variant = await db.query.variants.findFirst({
    where: and(eq(variants.announcementId, announcement.id), eq(variants.platform, 'telegram')),
  });
  const title = (variant?.payload as { title?: string } | undefined)?.title ?? '';
  if (title.includes('{{')) return null;
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, announcement.orgId), columns: { displayName: true } });
  return { title, orgName: org?.displayName };
}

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

  if (await orgIsReadOnly(db, announcement.orgId)) {
    await db.update(correctionLog).set({ status: 'failed' }).where(eq(correctionLog.id, correctionId));
    throw new Error(READ_ONLY_FAILED_REASON);
  }

  let source: Promise<SentHeading | null> | undefined;
  const heading = async (meta: Record<string, unknown> | null, channelIsShared: boolean, title?: string) => {
    const built = await (source ??= headingSource(db, announcement));
    return built && telegramHeading(title ?? built.title, telegramNameLine(meta, channelIsShared, built.orgName));
  };

  const deliveryRows = await db.query.deliveryLog.findMany({
    where: and(eq(deliveryLog.announcementId, correction.announcementId), eq(deliveryLog.status, 'sent')),
  });

  let editedCount = 0;
  let followUpCount = 0;
  let skippedCount = 0;

  for (const row of deliveryRows) {
    const channel = await db.query.channels.findFirst({ where: eq(channels.id, row.channelId) });
    if (!channel) continue;

    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, channel.platformConnectionId),
    });
    if (!conn) continue;

    try {
      const outcome = await correctChannel(db, { announcement, correction, channel, conn, row, heading });
      if (outcome === 'edited') editedCount++;
      else if (outcome === 'follow_up') followUpCount++;
      else skippedCount++;
    } catch (err) {
      console.error(`Correction dispatch failed for channel ${channel.id}:`, err);
      await noteDeadChannel(db, channel, err);
      // Continue to other channels — partial failures are acceptable
    }
  }

  await finishCorrection(db, correction, { announcementId: announcement.id, tookCount: editedCount + followUpCount });

  console.log(
    `Correction ${correctionId} dispatched: ${editedCount} edited, ${followUpCount} follow-ups, ${skippedCount} skipped`,
  );
}

/** The saved title changes once any channel took the correction, so a later one does not turn the channels that did back. */
async function finishCorrection(
  db: Db,
  correction: { id: string; correctedTitle: string | null },
  outcome: { announcementId: string; tookCount: number },
): Promise<void> {
  if (correction.correctedTitle && outcome.tookCount > 0) {
    await saveCorrectedTitle(db, outcome.announcementId, correction.correctedTitle);
  }
  await db.update(correctionLog).set({ status: 'sent' }).where(eq(correctionLog.id, correction.id));
}

/** Set after the dispatch: the edits above rebuild what was sent from the titles stored here. */
async function saveCorrectedTitle(db: Db, announcementId: string, title: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(announcements).set({ title }).where(eq(announcements.id, announcementId));
    const rows = await tx.query.variants.findMany({ where: eq(variants.announcementId, announcementId) });
    for (const row of rows) {
      const payload = row.payload as Record<string, unknown>;
      if (typeof payload['title'] !== 'string') continue;
      await tx
        .update(variants)
        .set({ payload: { ...payload, title } })
        .where(eq(variants.id, row.id));
    }
  });
}

async function editTeamsMessage(target: {
  token: string;
  meta: Record<string, unknown>;
  channelId: string;
  messageId: string;
  text: string;
}): Promise<void> {
  const { token, meta, channelId, messageId, text } = target;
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
        body: JSON.stringify({ body: { contentType: 'text', content: text } }),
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
      body: JSON.stringify({ type: 'message', text }),
    });
    if (!res.ok) throw new Error(`Teams edit error ${res.status}`);
  }
}

async function editMessage(
  target: {
    platform: string;
    encryptedToken: string;
    channelId: string;
    messageId: string;
    telegram?: { ids: string[]; markup: ReplyMarkup | undefined; text: string } | null;
    slackAck?: { token: string; acknowledged: boolean } | null;
  },
  correctedSource: string,
  meta: Record<string, unknown>,
  title: { title: string; changed: string | null },
): Promise<void> {
  const { platform, encryptedToken, channelId, messageId } = target;
  const body = withTitle.bind(null, platform, title.title);
  const token = encryptedToken ? decryptSecret(encryptedToken) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');

  if (platform === 'slack') {
    const client = new WebClient(token);
    const { slackAck } = target;
    const text = body(toSlack(correctedSource));
    const blocks = slackAck ? confirmBlocks(text, slackAck.acknowledged ? null : slackAck.token) : [];
    const result = await client.chat.update({ channel: channelId, ts: messageId, text, blocks });
    if (!result.ok) throw new Error(`Slack edit error: ${result.error}`);
  } else if (platform === 'telegram') {
    await editTelegramParts(
      token,
      channelId,
      target.telegram?.ids ?? [messageId],
      target.telegram?.text ?? sanitizeTelegramHtml(toTelegram(correctedSource)),
      target.telegram?.markup,
    );
  } else if (platform === 'discord') {
    await editDiscordMessage(token, channelId, messageId, toDiscord(correctedSource), title.changed ?? undefined);
  } else if (platform === 'teams') {
    const graph = meta['authType'] === 'oauth' && meta['teamId'] && meta['channelId'];
    const text = graph ? withTitle('teams-text', title.title, correctedSource) : body(correctedSource);
    await editTeamsMessage({ token, meta, channelId, messageId, text });
  } else if (platform === 'mattermost') {
    const serverUrl = (meta['serverUrl'] as string | undefined) ?? '';
    const res = await safeFetch(`${serverUrl}/api/v4/posts/${messageId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id: messageId, message: body(correctedSource) }),
    });
    if (!res.ok) throw new Error(`Mattermost edit error ${res.status}`);
  } else if (platform === 'rocketchat') {
    const serverUrl = (meta['serverUrl'] as string | undefined) ?? '';
    const userId = (meta['userId'] as string | undefined) ?? '';
    const res = await safeFetch(`${serverUrl}/api/v1/chat.update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Token': token, 'X-User-Id': userId },
      body: JSON.stringify({ roomId: channelId, msgId: messageId, text: body(correctedSource) }),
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
      body: JSON.stringify({ text: body(correctedSource) }),
    });
    if (!res.ok) throw new Error(`Google Chat edit error ${res.status}`);
  }
}

function followUpText(platform: string, source: string): string {
  if (platform === 'slack') return toSlack(source);
  if (platform === 'telegram') return toTelegram(source);
  if (platform === 'discord') return toDiscord(source);
  return source;
}

async function sendFollowUp(target: {
  platform: string;
  encryptedToken: string;
  channelId: string;
  correctedSource: string;
  meta: Record<string, unknown>;
  title: string | null;
}): Promise<void> {
  const { platform, encryptedToken, channelId, correctedSource, meta, title } = target;
  const text = followUpText(platform, correctedSource);
  const corrected = title ? `Correction: ${title}` : null;
  const message = `CORRECTION: ${title ? `${title}\n\n` : ''}${text}`;
  const plainText = corrected ? text : message;
  const slackText = corrected ? withTitle('slack', corrected, text) : message;
  const token = encryptedToken ? decryptSecret(encryptedToken) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');

  if (platform === 'slack') {
    const client = new WebClient(token);
    await client.chat.postMessage({
      channel: channelId,
      text: title ? withTitle('slack', title, text) : message,
      mrkdwn: true,
    });
  } else if (platform === 'telegram') {
    await sendTelegramMessage(encryptedToken || undefined, channelId, {
      title: corrected ?? '',
      text: sanitizeTelegramHtml(plainText),
    });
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
    await sendDiscordMessage(encryptedToken ?? '', channelId, {
      title: title ?? 'Correction',
      text: title ? text : message,
    });
  }
  // email corrections are handled via the email sender with a CORRECTION: prefix subject
}
