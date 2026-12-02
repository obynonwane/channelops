import { and, eq } from 'drizzle-orm';
import { announcements, approvalVotes, users } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listApprovalVotes(db: Db, orgId: string, announcementId: string) {
  return db
    .select({
      id: approvalVotes.id,
      approverId: approvalVotes.approverId,
      approverName: users.name,
      approverEmail: users.email,
      vote: approvalVotes.vote,
      note: approvalVotes.note,
      votedAt: approvalVotes.votedAt,
    })
    .from(approvalVotes)
    .innerJoin(announcements, eq(approvalVotes.announcementId, announcements.id))
    .leftJoin(users, eq(approvalVotes.approverId, users.id))
    .where(and(eq(approvalVotes.announcementId, announcementId), eq(announcements.orgId, orgId)));
}
