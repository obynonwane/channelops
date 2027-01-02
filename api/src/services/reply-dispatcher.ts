/**
 * Reply dispatcher — sends an operator reply back to the partner on the
 * originating platform. Used by POST /conversations/:id/reply.
 * Unlike the announcement dispatcher (which uses BullMQ), replies are
 * interactive and sent synchronously.
 */

import { WebClient } from '@slack/web-api';
import { eq, and } from 'drizzle-orm';
import { channels, platformConnections, monitoredMessages } from '../db/index.js';
import { assertCanSend } from './can-send.js';
import { sendEmail } from './mailer.js';
import { sendingFor } from './sending-identity.js';
import { isEmailBlocked } from '../repositories/block-list.js';
import { findReplyContext } from '../repositories/inbound-emails.js';
import type { Db } from '../db/index.js';
import { decryptSecret } from '../lib/secrets.js';
import { graphApiBase } from '../lib/whatsapp-graph.js';

/** `Re: …` once, whatever the partner's mail client already put on it. */
export function answerSubject(subject: string): string {
  const base = subject.trim() || 'your message';
  return /^re:/i.test(base) ? base : `Re: ${base}`;
}

function sharedTelegramToken(): string {
  const token = process.env['TELEGRAM_BOT_TOKEN'];
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN env var is not set');
  return token;
}

export async function dispatchReply(
  db: Db,
  msgId: string,
  orgId: string,
  replyText: string,
): Promise<{ sent: boolean; platform: string }> {
  await assertCanSend(db, orgId);
  const msg = await db.query.monitoredMessages.findFirst({
    where: and(eq(monitoredMessages.id, msgId), eq(monitoredMessages.orgId, orgId)),
  });
  if (!msg) throw new Error('Conversation not found');

  const channel = await db.query.channels.findFirst({
    where: eq(channels.id, msg.channelId),
  });
  if (!channel) throw new Error('Channel not found');

  const connection = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, channel.platformConnectionId),
  });
  if (!connection) throw new Error('Platform connection not found');

  const meta = connection.meta as Record<string, unknown> | null;
  // OAuth connections (Teams, Google Chat) store tokens in meta.accessToken rather than meta.token.
  // Webhook connections store the URL/token in meta.token.
  const isOAuthConnection = meta?.['authType'] === 'oauth';
  const storedToken = (meta?.['token'] ?? (channel.platform === 'telegram' ? meta?.['customBotToken'] : undefined)) as
    string | undefined;
  const usesSharedTelegramBot = channel.platform === 'telegram' && !storedToken && meta?.['sharedBot'] === true;
  if (!storedToken && !isOAuthConnection && !usesSharedTelegramBot) throw new Error('No token on connection');

  const token = storedToken ? decryptSecret(storedToken) : usesSharedTelegramBot ? sharedTelegramToken() : '';

  switch (channel.platform) {
    case 'slack': {
      const client = new WebClient(token);
      const res = await client.chat.postMessage({
        channel: channel.externalId,
        text: replyText,
        // Thread under the original message if we have its ts
        ...(msg.externalMsgId && { thread_ts: msg.externalMsgId }),
      });
      if (!res.ok) throw new Error(`Slack reply error: ${res.error}`);
      break;
    }

    case 'telegram': {
      const body: Record<string, unknown> = {
        chat_id: channel.externalId,
        text: replyText,
        parse_mode: 'HTML',
      };
      if (msg.externalMsgId) {
        const msgIdNum = parseInt(msg.externalMsgId, 10);
        if (!isNaN(msgIdNum)) body['reply_to_message_id'] = msgIdNum;
      }
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!data['ok']) throw new Error(`Telegram reply error: ${String(data['description'])}`);
      break;
    }

    case 'discord': {
      const body: Record<string, unknown> = { content: replyText };
      if (msg.externalMsgId) {
        body['message_reference'] = { message_id: msg.externalMsgId };
      }
      const res = await fetch(`https://discord.com/api/v10/channels/${channel.externalId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bot ${token}`,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Discord reply error ${res.status}: ${text}`);
      }
      break;
    }

    case 'teams': {
      const teamsMeta = connection.meta as Record<string, unknown> | null;
      if (teamsMeta?.['authType'] === 'oauth' && teamsMeta['teamId'] && teamsMeta['channelId']) {
        // OAuth connection: reply via Graph API
        const oauthToken = teamsMeta['accessToken'] ? decryptSecret(teamsMeta['accessToken'] as string) : token;
        const teamId = teamsMeta['teamId'] as string;
        const channelId = teamsMeta['channelId'] as string;
        const card = {
          type: 'message',
          attachments: [
            {
              contentType: 'application/vnd.microsoft.card.adaptive',
              content: {
                type: 'AdaptiveCard',
                version: '1.4',
                body: [{ type: 'TextBlock', text: replyText, wrap: true }],
              },
            },
          ],
        };
        const res = await fetch(
          `https://graph.microsoft.com/v1.0/teams/${encodeURIComponent(teamId)}/channels/${encodeURIComponent(channelId)}/messages`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${oauthToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(card),
          },
        );
        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Teams reply error ${res.status}: ${body}`);
        }
      } else {
        // Webhook mode: post MessageCard to the webhook URL (token holds the URL)
        const card = {
          '@type': 'MessageCard',
          '@context': 'http://schema.org/extensions',
          summary: replyText.slice(0, 100),
          sections: [{ text: replyText }],
        };
        const res = await fetch(token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(card),
        });
        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Teams reply error ${res.status}: ${body}`);
        }
      }
      break;
    }

    case 'whatsapp': {
      const phoneNumberId = (connection.meta as Record<string, string> | null)?.['phoneNumberId'] ?? '';
      if (!phoneNumberId) throw new Error('WhatsApp phoneNumberId missing from connection meta');
      const replyBody: Record<string, unknown> = {
        messaging_product: 'whatsapp',
        to: channel.externalId,
        type: 'text',
        text: { body: replyText },
        ...(msg.externalMsgId && { context: { message_id: msg.externalMsgId } }),
      };
      const waRes = await fetch(`${graphApiBase()}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(replyBody),
      });
      if (!waRes.ok) {
        const errData = (await waRes.json()) as Record<string, unknown>;
        const errMsg = (errData['error'] as Record<string, unknown> | undefined)?.['message'];
        throw new Error(`WhatsApp reply error: ${String(errMsg ?? waRes.status)}`);
      }
      break;
    }

    case 'sms': {
      const smsMeta = connection.meta as Record<string, string> | null;
      const accountSid = smsMeta?.['accountSid'] ?? '';
      const fromNumber = smsMeta?.['fromNumber'] ?? '';
      if (!accountSid || !fromNumber) throw new Error('SMS connection missing accountSid or fromNumber');
      const authToken = decryptSecret(smsMeta?.['token'] ?? '');
      const creds = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
      const body = new URLSearchParams({
        From: fromNumber,
        To: channel.externalId,
        Body: replyText.slice(0, 1600),
      }).toString();
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({ message: res.statusText }))) as { message?: string };
        throw new Error(`Twilio SMS reply error ${res.status}: ${data.message ?? res.statusText}`);
      }
      break;
    }

    case 'email': {
      const emailMeta = connection.meta as Record<string, string> | null;
      const fromEmail = emailMeta?.['fromEmail'] ?? '';
      const fromName = emailMeta?.['fromName'] ?? '';
      if (!fromEmail) throw new Error('Email connection missing fromEmail');
      if (await isEmailBlocked(db, orgId, channel.externalId)) {
        throw new Error(
          'This partner cannot receive email: they unsubscribed, the address bounced, or they reported spam.',
        );
      }
      const thread = await findReplyContext(db, orgId, msg.id);
      await sendEmail(
        {
          to: channel.externalId,
          subject: thread ? answerSubject(thread.subject) : 'Reply',
          text: replyText,
          plain: true,
          from: fromEmail,
          ...(fromName && { fromName }),
          ...(thread && {
            replyTo: `r+${thread.token}@${thread.replyDomain}`,
            ...(thread.messageId && { headers: { 'In-Reply-To': thread.messageId, References: thread.messageId } }),
          }),
        },
        await sendingFor(db, orgId, fromEmail),
      );
      break;
    }

    case 'line': {
      const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: channel.externalId, messages: [{ type: 'text', text: replyText }] }),
      });
      if (!lineRes.ok) throw new Error(`Line reply error ${lineRes.status}`);
      break;
    }

    case 'viber': {
      const viberRes = await fetch('https://chatapi.viber.com/pa/send_message', {
        method: 'POST',
        headers: { 'X-Viber-Auth-Token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiver: channel.externalId,
          type: 'text',
          text: replyText,
          sender: { name: process.env['APP_NAME'] ?? 'ChannelOps' },
        }),
      });
      if (!viberRes.ok) throw new Error(`Viber reply error ${viberRes.status}`);
      break;
    }

    case 'google_chat': {
      const gcMeta = connection.meta as Record<string, unknown> | null;
      if (gcMeta?.['authType'] === 'oauth' && gcMeta['spaceName']) {
        // OAuth connection: reply via Google Chat API
        const oauthToken = gcMeta['accessToken'] ? decryptSecret(gcMeta['accessToken'] as string) : token;
        const spaceName = gcMeta['spaceName'] as string;
        const gcRes = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${oauthToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: replyText }),
        });
        if (!gcRes.ok) {
          const body = await gcRes.text();
          throw new Error(`Google Chat reply error ${gcRes.status}: ${body}`);
        }
      } else {
        // Webhook mode: post to the webhook URL
        const gcRes = await fetch(token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: `**Reply**\n\n${replyText}`,
            username: process.env['APP_NAME'] ?? 'ChannelOps',
          }),
        });
        if (!gcRes.ok) {
          const body = await gcRes.text();
          throw new Error(`Google Chat reply error ${gcRes.status}: ${body}`);
        }
      }
      break;
    }

    case 'mattermost':
    case 'rocketchat': {
      const text = channel.platform === 'mattermost' ? `#### Reply\n\n${replyText}` : `**Reply**\n\n${replyText}`;
      const whRes = await fetch(token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, username: process.env['APP_NAME'] ?? 'ChannelOps' }),
      });
      if (!whRes.ok) {
        const body = await whRes.text();
        throw new Error(`${channel.platform} reply error ${whRes.status}: ${body}`);
      }
      break;
    }

    default:
      throw new Error(`Reply not yet supported for platform: ${channel.platform}`);
  }

  return { sent: true, platform: channel.platform };
}
