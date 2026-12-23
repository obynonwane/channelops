import { and, eq, inArray } from 'drizzle-orm';
import { announcements, approvalVotes, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';
import { announcementIdInOrg } from './announcements.js';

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

export async function deleteApprovalVotes(db: Db | Tx, orgId: string, announcementId: string) {
  await db
    .delete(approvalVotes)
    .where(
      and(
        eq(approvalVotes.announcementId, announcementId),
        inArray(approvalVotes.announcementId, announcementIdInOrg(db, orgId, announcementId)),
      ),
    );
}
