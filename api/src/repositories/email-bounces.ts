import { emailBounces } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function recordEmailBounce(
  db: Db,
  data: { orgId: string; channelId?: string; email: string; bounceType: string; bounceCode?: string },
) {
  await db.insert(emailBounces).values({
    orgId: data.orgId,
    ...(data.channelId && { channelId: data.channelId }),
    email: data.email,
    bounceType: data.bounceType,
    ...(data.bounceCode && { bounceCode: data.bounceCode }),
    attemptCount: 1,
  });
}
