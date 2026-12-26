/**
 * Reminder processor — runs inside BullMQ worker on the reminders queue.
 *
 * Job lifecycle per reminder_config:
 *   1. Load all pending (non-acknowledged) targets.
 *   2. For each target, send the reminder message via the right platform sender.
 *   3. Increment send_count and last_sent_at.
 *   4. If send_count >= max_sends OR deadline passed → mark target opted_out.
 *   5. If all targets are acknowledged or opted_out → mark reminder ended.
 */

import { eq, and, lt } from 'drizzle-orm';
import { createDb, reminderConfigs, reminderTargets, channels, platformConnections } from '../db/index.js';
import { reminderBranding } from '../lib/reminder-branding.js';
import { sendSlackMessage } from '../senders/slack.js';
import { sendTelegramMessage } from '../senders/telegram.js';
import { orgIsReadOnly } from '../lib/read-only.js';
import { connectionToken } from '../lib/telegram-token.js';
import { sharedAwareLook, withTelegramNameLine } from '../lib/own-identity.js';
import { connectionIdFor, lookOrOrg, ownsChannelsOf, skipsChosenBot } from '../lib/via-connection.js';
import { sendDiscordMessage } from '../senders/discord.js';
import { noteDeadChannel } from '../lib/channel-disconnect.js';
import { formatReminderText } from '../lib/reminder-format.js';

export type ReminderJob = {
  reminderId: string;
};

export async function processReminder(data: ReminderJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { reminderId } = data;

  const reminder = await db.query.reminderConfigs.findFirst({ where: eq(reminderConfigs.id, reminderId) });
  if (!reminder) throw new Error(`Reminder ${reminderId} not found`);
  if (reminder.status !== 'active') return; // paused or ended — skip
  if (await orgIsReadOnly(db, reminder.orgId)) return; // a run is skipped, not delayed: the deadline still counts

  const now = new Date();
  const deadlinePassed = reminder.deadlineAt !== null && reminder.deadlineAt < now;

  // Load all pending targets with their channels.
  const targets = await db.query.reminderTargets.findMany({
    where: and(eq(reminderTargets.reminderId, reminderId), eq(reminderTargets.status, 'pending')),
    with: { channel: true },
  });

  if (targets.length === 0) {
    // All targets acknowledged — mark reminder ended.
    await db.update(reminderConfigs).set({ status: 'ended', updatedAt: now }).where(eq(reminderConfigs.id, reminderId));
    return;
  }

  const payloadFor = (platform: string) => ({
    title: reminder.title,
    text: formatReminderText(platform, reminder.message),
    ...(reminder.attachmentUrls.length > 0 && { attachmentUrls: reminder.attachmentUrls }),
  });
  const brandingFor = reminderBranding(db, reminder.orgId);

  for (const target of targets) {
    const ch = target.channel;

    // Opt out when the deadline passed, max sends are reached, the channel was removed, or its env no longer
    // matches the reminder's (test and live never cross).
    if (deadlinePassed || target.sendCount >= reminder.maxSends || ch.removedAt || ch.env !== reminder.env) {
      await db.update(reminderTargets).set({ status: 'opted_out' }).where(eq(reminderTargets.id, target.id));
      continue;
    }

    // Get platform connection for the token.
    const connectionId = connectionIdFor(ch, reminder.viaConnections);
    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, connectionId),
    });
    if (!conn || (connectionId !== ch.platformConnectionId && !ownsChannelsOf(conn, reminder.orgId, ch))) continue;

    if (await skipsChosenBot(db, reminder.viaConnections, ch, conn, target)) continue;
    const meta = conn.meta as Record<string, unknown> | null;
    const lookFor = async () =>
      withTelegramNameLine(
        ch.platform,
        await lookOrOrg(db, {
          orgId: reminder.orgId,
          connectionId,
          spaceId: reminder.spaceId,
          org: sharedAwareLook(ch.platform, meta, await brandingFor(ch.isShared), ch.isShared),
        }),
        meta,
        ch.isShared,
      );

    const encryptedToken = connectionToken(ch.platform, meta);
    const isSharedBot = meta?.['sharedBot'] === true;
    if (!encryptedToken && !isSharedBot) continue;

    try {
      if (ch.platform === 'slack') {
        await sendSlackMessage(encryptedToken ?? '', ch.externalId, payloadFor('slack'), await lookFor());
      } else if (ch.platform === 'telegram') {
        await sendTelegramMessage(encryptedToken, ch.externalId, payloadFor('telegram'), await lookFor());
      } else if (ch.platform === 'discord') {
        await sendDiscordMessage(encryptedToken ?? '', ch.externalId, payloadFor('discord'));
      } else {
        // Unsupported platform — skip silently.
        continue;
      }

      await db
        .update(reminderTargets)
        .set({
          sendCount: target.sendCount + 1,
          lastSentAt: now,
        })
        .where(eq(reminderTargets.id, target.id));
    } catch (err) {
      // Log and continue — don't fail the whole job for one channel.
      console.error(`[reminders] failed to send to channel ${ch.id}:`, err);
      await noteDeadChannel(db, ch, err);
    }
  }

  // After processing, check if all targets are now done (acked or opted_out).
  const stillPending = await db.query.reminderTargets.findFirst({
    where: and(eq(reminderTargets.reminderId, reminderId), eq(reminderTargets.status, 'pending')),
  });

  if (!stillPending) {
    await db.update(reminderConfigs).set({ status: 'ended', updatedAt: now }).where(eq(reminderConfigs.id, reminderId));
  }
}
