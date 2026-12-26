import { auditLog } from '../db/index.js';
import type { Db } from '../db/client.js';

export async function logActivity(
  db: Db,
  params: {
    orgId: string;
    actorId: string | null;
    action: string;
    spaceId?: string | null | undefined;
    targetType?: string | null | undefined;
    targetId?: string | null | undefined;
    metadata?: Record<string, unknown> | null | undefined;
  },
) {
  try {
    await db.insert(auditLog).values({
      orgId: params.orgId,
      actorId: params.actorId,
      action: params.action,
      spaceId: params.spaceId != null ? params.spaceId : null,
      targetType: params.targetType != null ? params.targetType : null,
      targetId: params.targetId != null ? params.targetId : null,
      metadata: params.metadata != null ? params.metadata : null,
    });
  } catch {
    // Never let audit logging crash the main operation
  }
}
