import { eq, and, sql } from 'drizzle-orm';
import { createDb, audiences, channelAudiences, channels, platformConnections } from '../db/index.js';

const SANDBOX_AUDIENCE = 'Sandbox';

export type SandboxSetupJob = {
  platformConnectionId: string;
  orgId: string;
};

export async function processSandboxSetup(data: SandboxSetupJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const existing = await db.query.channels.findFirst({
    where: and(eq(channels.platformConnectionId, data.platformConnectionId), eq(channels.env, 'test')),
  });
  if (existing) return;

  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, data.platformConnectionId),
  });
  if (!conn) return;

  await db.transaction(async (tx) => {
    await tx.insert(audiences).values({ orgId: data.orgId, name: SANDBOX_AUDIENCE }).onConflictDoNothing();
    const audience = await tx.query.audiences.findFirst({
      where: and(eq(audiences.orgId, data.orgId), sql`lower(${audiences.name}) = lower(${SANDBOX_AUDIENCE})`),
    });
    if (!audience) throw new Error('Could not create the Sandbox audience');
    const [channel] = await tx
      .insert(channels)
      .values({
        orgId: data.orgId,
        platformConnectionId: data.platformConnectionId,
        platform: conn.platform,
        externalId: `sandbox-${data.platformConnectionId}`,
        name: `${conn.platform} (sandbox)`,
        env: 'test',
      })
      .returning({ id: channels.id });
    if (!channel) throw new Error('Could not create the sandbox channel');
    await tx.insert(channelAudiences).values({ channelId: channel.id, audienceId: audience.id });
  });
}
