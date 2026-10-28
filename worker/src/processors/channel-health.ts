import { eq, and } from 'drizzle-orm';
import {
  createDb,
  channels,
  channelHealth,
  platformConnections,
} from '../db/index.js';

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
      const res = await fetch('https://slack.com/api/auth.test', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json() as { ok: boolean };
      isHealthy = body.ok;
    } else if (channel.platform === 'telegram') {
      const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
      const body = await res.json() as { ok: boolean };
      isHealthy = body.ok;
    } else if (channel.platform === 'discord') {
      const res = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bot ${token}` },
      });
      isHealthy = res.ok;
    } else {
      // Teams, WhatsApp, SMS, email, etc. — assume healthy when token exists
      isHealthy = !!token;
    }
  } catch {
    isHealthy = false;
  }

  const now = new Date();
  const status = isHealthy ? 'connected' : 'disconnected';

  await db
    .insert(channelHealth)
    .values({
      channelId: channel.id,
      status,
      lastCheckedAt: now,
      ...((!isHealthy) && { disconnectedAt: now }),
    })
    .onConflictDoUpdate({
      target: channelHealth.channelId,
      set: {
        status,
        lastCheckedAt: now,
        ...((!isHealthy) && { disconnectedAt: now }),
      },
    });
}

/** Enqueue health-check jobs for all live channels. Called on a repeatable schedule. */
export async function scheduleChannelHealthChecks(
  queue: import('bullmq').Queue<ChannelHealthJob>
): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const liveChannels = await db.query.channels.findMany({
    columns: { id: true },
    where: eq(channels.env, 'live'),
  });

  await Promise.all(
    liveChannels.map(ch =>
      queue.add('check', { channelId: ch.id }, { jobId: `health-${ch.id}` })
    )
  );
}
