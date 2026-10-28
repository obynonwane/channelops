import { eq, and } from 'drizzle-orm';
import {
  createDb,
  channels,
  platformConnections,
} from '../db/index.js';

export type SandboxSetupJob = {
  platformConnectionId: string;
  orgId: string;
};

export async function processSandboxSetup(data: SandboxSetupJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const existing = await db.query.channels.findFirst({
    where: and(
      eq(channels.platformConnectionId, data.platformConnectionId),
      eq(channels.env, 'test')
    ),
  });
  if (existing) return;

  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, data.platformConnectionId),
  });
  if (!conn) return;

  await db.insert(channels).values({
    orgId: data.orgId,
    platformConnectionId: data.platformConnectionId,
    platform: conn.platform,
    externalId: `sandbox-${data.platformConnectionId}`,
    name: `${conn.platform} (sandbox)`,
    env: 'test',
  });
}
