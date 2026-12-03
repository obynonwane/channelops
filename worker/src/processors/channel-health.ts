import { eq, and } from 'drizzle-orm';
import { createDb, channels, channelHealth, platformConnections } from '../db/index.js';
import { emitWebhookEvent } from '../lib/emit-webhook.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { telegramBotToken } from '../lib/telegram-token.js';
import { webAppUrl } from '../lib/web-app-url.js';

export type ChannelHealthJob = { channelId: string };

export async function processChannelHealth(data: ChannelHealthJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const channel = await db.query.channels.findFirst({
    where: eq(channels.id, data.channelId),
  });
  if (!channel) return;

  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, channel.platformConnectionId),
  });
  if (!conn) return;

  const meta = conn.meta as Record<string, string> | null;
  const token = meta?.['token'];

  let isHealthy = false;

  try {
    if (channel.platform === 'slack') {
      const { decryptSecret } = await import('../db/index.js');
      const decrypted = token ? decryptSecret(token) : '';
      const res = await fetch('https://slack.com/api/auth.test', {
        headers: { Authorization: `Bearer ${decrypted}` },
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      isHealthy = body.ok;
      // Token was revoked — mark the platform connection as revoked so the UI shows a reconnect banner.
      if (!body.ok && (body.error === 'invalid_auth' || body.error === 'token_revoked')) {
        await db.update(platformConnections).set({ status: 'revoked' }).where(eq(platformConnections.id, conn.id));
      }
    } else if (channel.platform === 'telegram') {
      const own = telegramBotToken(meta);
      const { decryptSecret } = await import('../db/index.js');
      const botToken = own ? decryptSecret(own) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');
      const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
      const body = (await res.json()) as { ok: boolean };
      isHealthy = body.ok;
    } else if (channel.platform === 'discord') {
      const res = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bot ${token}` },
      });
      isHealthy = res.ok;
    } else if (channel.platform === 'teams') {
      const { decryptSecret } = await import('../db/index.js');
      const typedMeta = meta as Record<string, unknown> | null;
      if (typedMeta?.['authType'] === 'oauth' && typedMeta['accessToken']) {
        const accessToken = decryptSecret(typedMeta['accessToken'] as string);
        const res = await fetch('https://graph.microsoft.com/v1.0/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        isHealthy = res.ok;
        if (!res.ok && (res.status === 401 || res.status === 403)) {
          await db.update(platformConnections).set({ status: 'revoked' }).where(eq(platformConnections.id, conn.id));
        }
      } else {
        isHealthy = !!token;
      }
    } else if (channel.platform === 'google_chat') {
      const { decryptSecret } = await import('../db/index.js');
      const typedMeta = meta as Record<string, unknown> | null;
      if (typedMeta?.['authType'] === 'oauth' && typedMeta['accessToken']) {
        const accessToken = decryptSecret(typedMeta['accessToken'] as string);
        const res = await fetch('https://www.googleapis.com/oauth2/v1/tokeninfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        isHealthy = res.ok;
        if (!res.ok && res.status === 401) {
          await db.update(platformConnections).set({ status: 'revoked' }).where(eq(platformConnections.id, conn.id));
        }
      } else {
        isHealthy = !!token;
      }
    } else {
      // WhatsApp, SMS, email, etc. — assume healthy when token exists
      isHealthy = !!token;
    }
  } catch {
    isHealthy = false;
  }

  const now = new Date();
  const status = isHealthy ? 'connected' : 'disconnected';

  // Check previous status before updating — only notify on transition to disconnected
  const previous = await db.query.channelHealth.findFirst({
    where: eq(channelHealth.channelId, channel.id),
    columns: { status: true },
  });

  await db
    .insert(channelHealth)
    .values({
      channelId: channel.id,
      status,
      lastCheckedAt: now,
      ...(!isHealthy && { disconnectedAt: now }),
    })
    .onConflictDoUpdate({
      target: channelHealth.channelId,
      set: {
        status,
        lastCheckedAt: now,
        ...(!isHealthy && { disconnectedAt: now }),
      },
    });

  // Only fire events on transition from connected → disconnected
  if (!isHealthy && previous?.status !== 'disconnected') {
    const appUrl = webAppUrl();
    const platformLabel = channel.platform.charAt(0).toUpperCase() + channel.platform.slice(1).replace('_', ' ');

    await emitWebhookEvent({
      event: 'channel.disconnected',
      orgId: channel.orgId,
      payload: { channelId: channel.id, platform: channel.platform, channelName: channel.name },
    }).catch(() => {});

    await notifyOrgAdmins(
      channel.orgId,
      `Channel disconnected — ${channel.name} on ${platformLabel}`,
      `Your ${platformLabel} channel "${channel.name}" has disconnected. Partners on this channel are no longer receiving announcements.\n\nReconnect it at: ${appUrl}/channels`,
    ).catch(() => {});
  }
}

/** Enqueue health-check jobs for all live channels. Called on a repeatable schedule. */
export async function scheduleChannelHealthChecks(queue: import('bullmq').Queue<ChannelHealthJob>): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const liveChannels = await db.query.channels.findMany({
    columns: { id: true },
    where: eq(channels.env, 'live'),
  });

  await Promise.all(liveChannels.map((ch) => queue.add('check', { channelId: ch.id }, { jobId: `health-${ch.id}` })));
}
