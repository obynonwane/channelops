import { eq, and, isNull } from 'drizzle-orm';
import { createDb, channels, channelHealth, platformConnections, decryptSecret } from '../db/index.js';
import {
  checkDiscordToken,
  checkSlackChannel,
  checkTelegramBot,
  checkTelegramChat,
  checkWhatsAppNumber,
  type ChannelVerdict,
} from '../lib/channel-health-checks.js';
import { markChannelDisconnected, recordDeadChannel } from '../lib/channel-disconnect.js';
import { DeadChannelError } from '../lib/send-errors.js';
import { telegramBotToken } from '../lib/telegram-token.js';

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
      const bot = await checkTelegramBot(botToken);
      if (bot === 'unknown') return;
      if (bot === 'revoked') {
        // A rejected shared token is ours to fix: the channels keep their last state rather than all turning disconnected.
        if (own) {
          await recordDeadChannel(
            db,
            channel,
            new DeadChannelError('Telegram no longer accepts this bot.', 'connection'),
          );
        } else {
          console.error('[channel-health] the shared Telegram bot token was rejected');
        }
        return;
      }
      isHealthy = true;
    } else if (channel.platform === 'discord') {
      const webhook = !token && !!meta?.['webhookUrl'];
      const stored = webhook ? meta?.['webhookUrl'] : token;
      let secret = '';
      try {
        secret = stored ? decryptSecret(stored) : '';
      } catch (err) {
        console.error(
          '[channel-health] a Discord secret could not be decrypted:',
          err instanceof Error ? err.message : err,
        );
        return;
      }
      const answer = await checkDiscordToken(secret, webhook ? 'webhook' : 'bot');
      if (answer === 'unknown' && (await wasDisconnected(db, channel.id))) return;
      isHealthy = answer !== 'gone';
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
    } else if (channel.platform === 'whatsapp' && meta?.['method'] !== 'linked' && token && meta?.['phoneNumberId']) {
      let plain: string;
      try {
        plain = decryptSecret(token);
      } catch (err) {
        console.error('[channel-health] cannot decrypt the WhatsApp token:', err);
        return;
      }
      const answer = await checkWhatsAppNumber(plain, meta['phoneNumberId']);
      if (answer === 'unknown') return;
      if (answer === 'gone') {
        await db.update(platformConnections).set({ status: 'revoked' }).where(eq(platformConnections.id, conn.id));
      }
      isHealthy = answer === 'healthy';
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

  const verdict = isHealthy ? await channelVerdict(channel, meta) : 'gone';
  if (verdict === 'gone') {
    await markChannelDisconnected(db, channel);
    return;
  }
  if (await staysDisconnected(db, channel.platform, channel.id, verdict)) return;

  const now = new Date();
  await db
    .insert(channelHealth)
    .values({ channelId: channel.id, status: 'connected', lastCheckedAt: now })
    .onConflictDoUpdate({ target: channelHealth.channelId, set: { status: 'connected', lastCheckedAt: now } });
}

/** A Telegram group stays disconnected until the user reconnects it, however reachable it still is. Any platform keeps it on an unclear answer. */
async function staysDisconnected(
  db: ReturnType<typeof createDb>,
  platform: string,
  channelId: string,
  verdict: ChannelVerdict,
): Promise<boolean> {
  if (verdict !== 'unknown' && platform !== 'telegram') return false;
  return wasDisconnected(db, channelId);
}

async function wasDisconnected(db: ReturnType<typeof createDb>, channelId: string): Promise<boolean> {
  const previous = await db.query.channelHealth.findFirst({
    where: eq(channelHealth.channelId, channelId),
    columns: { status: true },
  });
  return previous?.status === 'disconnected';
}

/** Asks Slack or Telegram about the channel itself. Other platforms have no such check. */
async function channelVerdict(
  channel: { platform: string; externalId: string },
  meta: Record<string, unknown> | null,
): Promise<ChannelVerdict> {
  if (channel.platform === 'slack') {
    const token = typeof meta?.['token'] === 'string' ? decryptSecret(meta['token']) : '';
    const granted = Array.isArray(meta?.['grantedScopes']) ? (meta['grantedScopes'] as string[]) : [];
    return checkSlackChannel(token, channel.externalId, granted);
  }
  if (channel.platform === 'telegram') {
    const own = telegramBotToken(meta);
    const botToken = own ? decryptSecret(own) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');
    return checkTelegramChat(botToken, channel.externalId);
  }
  return 'healthy';
}

/** Enqueue health-check jobs for all live channels. Called on a repeatable schedule. */
export async function scheduleChannelHealthChecks(queue: import('bullmq').Queue<ChannelHealthJob>): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const liveChannels = await db.query.channels.findMany({
    columns: { id: true },
    where: and(eq(channels.env, 'live'), isNull(channels.removedAt)),
  });

  // BullMQ drops an add whose job id already exists, so the id carries the hour.
  const hour = Math.floor(Date.now() / 3_600_000);
  await Promise.all(
    liveChannels.map((ch) =>
      queue.add(
        'check',
        { channelId: ch.id },
        { jobId: `health-${ch.id}-${hour}`, removeOnComplete: true, removeOnFail: true },
      ),
    ),
  );
}
