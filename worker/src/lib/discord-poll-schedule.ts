import type { Queue } from 'bullmq';

const FAST_MS = 30_000;
const SAFETY_NET_MS = 300_000;

/** 30 s by default; 5 min once the live Gateway process is switched on and the poll is only a safety net. */
export function discordPollEveryMs(env: NodeJS.ProcessEnv = process.env): number {
  if (env['DISCORD_GATEWAY_ENABLED'] !== 'true') return FAST_MS;
  const asked = Number(env['DISCORD_POLL_EVERY_MS']);
  return Number.isFinite(asked) && asked >= FAST_MS ? asked : SAFETY_NET_MS;
}

/** BullMQ keeps a repeat under its interval, so a changed interval needs the old schedule removed or both would run. */
export async function scheduleDiscordPoll(queue: Queue, everyMs: number): Promise<void> {
  for (const job of await queue.getRepeatableJobs()) {
    if (job.name === 'poll' && Number(job.every) !== everyMs) await queue.removeRepeatableByKey(job.key);
  }
  await queue.add('poll', {}, { repeat: { every: everyMs }, jobId: 'discord-poll-repeatable' });
}
