/**
 * Ack poll — runs every 2.5 min via BullMQ repeatable job.
 * Checks Slack and Discord reactions on sent messages to auto-acknowledge.
 * Also sends reminder nudges to partners who haven't acked past the deadline.
 */

import { eq, and, lt, isNull, count } from 'drizzle-orm';
import { createDb, announcementAcks, announcements, channels, platformConnections, deliveryLog, decryptSecret, getSystemSetting } from '../db/index.js';
import { emitWebhookEvent } from '../lib/emit-webhook.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { pollDiscordReactions } from '../senders/discord.js';

async function markAcknowledged(
  db: ReturnType<typeof createDb>,
  ackId: string,
  announcementId: string,
  platform: string,
  now: Date
): Promise<void> {
  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: now, platform })
    .where(eq(announcementAcks.id, ackId));

  const [remainingPending] = await db.select({ cnt: count() }).from(announcementAcks)
    .where(and(eq(announcementAcks.announcementId, announcementId), eq(announcementAcks.status, 'pending')));
  if ((remainingPending?.cnt ?? 0) === 0) {
    const [confirmedCount] = await db.select({ cnt: count() }).from(announcementAcks)
      .where(eq(announcementAcks.announcementId, announcementId));
    const ann = await db.query.announcements.findFirst({
      where: eq(announcements.id, announcementId),
      columns: { orgId: true },
    });
    if (ann) {
      await emitWebhookEvent({
        event: 'ack.completed',
        orgId: ann.orgId,
        payload: { announcementId, confirmedCount: confirmedCount?.cnt ?? 0 },
      }).catch(() => {});
    }
  }
}

export async function processAckPoll(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();

  // ── 1. Slack + Discord reaction polling ──────────────────────────────────
  const pendingAcks = await db.query.announcementAcks.findMany({
    where: and(
      eq(announcementAcks.status, 'pending'),
      isNull(announcementAcks.acknowledgedAt)
    ),
  });

  for (const ack of pendingAcks) {
    if (!ack.channelId) continue;

    const channel = await db.query.channels.findFirst({
      where: eq(channels.id, ack.channelId),
    });
    if (!channel || (channel.platform !== 'slack' && channel.platform !== 'discord')) continue;

    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, channel.platformConnectionId),
    });
    if (!conn) continue;

    const meta = conn.meta as Record<string, string> | null;
    const encryptedToken = meta?.['token'];
    if (!encryptedToken) continue;

    let botToken: string;
    try {
      botToken = decryptSecret(encryptedToken);
    } catch {
      continue;
    }

    const delivery = await db.query.deliveryLog.findFirst({
      where: and(
        eq(deliveryLog.announcementId, ack.announcementId),
        eq(deliveryLog.channelId, ack.channelId)
      ),
    });
    if (!delivery?.messageId) continue;

    try {
      if (channel.platform === 'slack') {
        const res = await fetch(
          `https://slack.com/api/reactions.get?channel=${encodeURIComponent(channel.externalId)}&timestamp=${encodeURIComponent(delivery.messageId)}`,
          { headers: { Authorization: `Bearer ${botToken}` } }
        );
        const json = await res.json() as {
          ok: boolean;
          message?: { reactions?: Array<{ name: string; users: string[] }> };
        };

        if (!json.ok || !json.message?.reactions) continue;

        const ackReactionsStr = await getSystemSetting('slack_ack_reactions');
        const ackReactions = ackReactionsStr.split(',').map(s => s.trim()).filter(Boolean);
        const hasAck = json.message.reactions.some(r => ackReactions.includes(r.name));
        if (hasAck) {
          await markAcknowledged(db, ack.id, ack.announcementId, 'slack', now);
        }
      } else if (channel.platform === 'discord') {
        // Skip webhook-mode connections — they can't post reactions
        if ((meta as Record<string, string> | null)?.['mode'] === 'webhook') continue;

        const { hasAck } = await pollDiscordReactions(botToken, channel.externalId, delivery.messageId);
        if (hasAck) {
          await markAcknowledged(db, ack.id, ack.announcementId, 'discord', now);
        }
      }
    } catch {
      // Non-fatal — just skip this one
    }
  }

  // ── 2. Ack deadline approaching (within 24h) — notify org admins ────────────
  const twentyFourHoursFromNow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';

  const approachingDeadlineAnns = await db.query.announcements.findMany({
    where: and(
      eq(announcements.requestAck, true),
      // deadline is in the future but within 24 hours
      lt(announcements.ackDeadlineAt!, twentyFourHoursFromNow),
    ),
    columns: { id: true, orgId: true, title: true, ackDeadlineAt: true },
  });

  for (const ann of approachingDeadlineAnns) {
    if (!ann.ackDeadlineAt || ann.ackDeadlineAt <= now) continue;
    const pendingCount = await db.select({ cnt: count() }).from(announcementAcks)
      .where(and(eq(announcementAcks.announcementId, ann.id), eq(announcementAcks.status, 'pending')));
    const totalCount = await db.select({ cnt: count() }).from(announcementAcks)
      .where(eq(announcementAcks.announcementId, ann.id));
    const pending = pendingCount[0]?.cnt ?? 0;
    const total = totalCount[0]?.cnt ?? 0;
    if (pending === 0) continue;

    const hoursLeft = Math.ceil((ann.ackDeadlineAt.getTime() - now.getTime()) / (60 * 60 * 1000));
    await notifyOrgAdmins(
      ann.orgId,
      `Reminder deadline approaching — ${ann.title}`,
      `Your announcement "${ann.title}" has a confirmation deadline in ${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}.\n\n${total - pending} of ${total} partners have confirmed. ${pending} still pending.\n\nView status: ${appUrl}/announcements/${ann.id}/acks`,
    ).catch(() => {});
  }

  // ── 3. Overdue nudge emails ───────────────────────────────────────────────
  // Find announcements with a past ack deadline that still have pending acks
  const overdueAnns = await db.query.announcements.findMany({
    where: and(
      eq(announcements.requestAck, true),
      lt(announcements.ackDeadlineAt!, now)
    ),
    columns: { id: true, orgId: true, title: true, ackDeadlineAt: true, maxAckFollowUps: true },
  });

  const resendKey = process.env['RESEND_API_KEY'];

  for (const ann of overdueAnns) {
    const overdue = await db.query.announcementAcks.findMany({
      where: and(
        eq(announcementAcks.announcementId, ann.id),
        eq(announcementAcks.status, 'pending')
      ),
    });
    if (overdue.length === 0) continue;
    if (!resendKey) continue;

    const maxNudges = ann.maxAckFollowUps ?? 3;

    // Send a reminder email to each overdue partner's email channel
    for (const ack of overdue) {
      // Stop sending nudges once the cap is reached
      if (ack.nudgeCount >= maxNudges) continue;

      if (!ack.channelId || !ack.ackToken) continue;
      const channel = await db.query.channels.findFirst({
        where: and(eq(channels.id, ack.channelId), eq(channels.platform, 'email')),
      });
      if (!channel) continue;

      const sent = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
          to: channel.externalId,
          subject: `Reminder: action required — "${ann.title}"`,
          html: `<p>This is a reminder that your acknowledgment is overdue for the message <strong>"${ann.title}"</strong>.</p>
<p><a href="${appUrl}/ack/${ack.ackToken}">Click here to confirm →</a></p>
<p>Need more time? <a href="${appUrl}/ack/extend?token=${ack.ackToken}">Request an extension</a></p>`,
        }),
      }).catch(() => null);

      // Increment nudge counter on successful send
      if (sent?.ok) {
        await db
          .update(announcementAcks)
          .set({ nudgeCount: ack.nudgeCount + 1 })
          .where(eq(announcementAcks.id, ack.id));
      }
    }
  }
}
