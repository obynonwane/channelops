/**
 * Approval escalation processor.
 * Runs every 15 minutes — finds announcements stuck in pending_approval past their
 * escalationTimeoutHours and acts according to escalationAction.
 * Also routes pending approvals around OOO designated approvers to their backups.
 */

import { eq, and } from 'drizzle-orm';
import { createDb, announcements, orgs, users, spaces } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { approvalOooBackupEmail, approvalStuckEmail } from '../services/email-templates.js';
import { webAppUrl } from '../lib/web-app-url.js';

export async function processApprovalEscalations(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();

  // ── OOO routing: reassign pending approvals to backup approvers ────────────
  const pendingForOoo = await db.query.announcements.findMany({
    where: eq(announcements.status, 'pending_approval'),
    columns: { id: true, spaceId: true, orgId: true, approvedBy: true },
  });

  for (const ann of pendingForOoo) {
    const space = await db.query.spaces.findFirst({
      where: eq(spaces.id, ann.spaceId),
      columns: { approvalDesignated: true },
    });
    if (!space?.approvalDesignated) continue;

    const designated = await db.query.users.findFirst({
      where: eq(users.id, space.approvalDesignated),
      columns: { id: true, approvalUnavailableUntil: true, approvalBackupUserId: true },
    });
    if (!designated) continue;

    const isOoo = !!(designated.approvalUnavailableUntil && designated.approvalUnavailableUntil > now);
    if (!isOoo || !designated.approvalBackupUserId) continue;

    // Reroute: update space's approval_designated to the backup for this announcement's notification
    // We log the reroute — space config is not mutated (backup is per-user, not permanent)
    console.log(
      `[approval-escalation] OOO reroute: ann=${ann.id} designated=${designated.id} backup=${designated.approvalBackupUserId}`,
    );

    const appUrl = webAppUrl();
    const backup = await db.query.users.findFirst({
      where: eq(users.id, designated.approvalBackupUserId),
      columns: { email: true, name: true },
    });
    if (backup) {
      await sendEmail({
        to: backup.email,
        subject: `You have a pending approval (covering for OOO team member)`,
        html: approvalOooBackupEmail({
          backupName: backup.name ?? 'there',
          announcementUrl: `${appUrl}/announcements/${ann.id}`,
        }),
        text: `Hi ${backup.name},\n\nYou are covering approval duties while your colleague is out. An announcement is waiting for your review.\n\n${appUrl}/announcements/${ann.id}`,
      }).catch((err) => console.error('[approval-escalation] OOO backup email failed:', err));
    }
  }

  // Find all announcements stuck in pending_approval
  const pending = await db.query.announcements.findMany({
    where: and(eq(announcements.status, 'pending_approval')),
    columns: {
      id: true,
      orgId: true,
      title: true,
      createdBy: true,
      updatedAt: true,
      escalationTimeoutHours: true,
      escalationAction: true,
    },
  });

  for (const ann of pending) {
    if (!ann.escalationTimeoutHours) continue;

    const timeoutMs = ann.escalationTimeoutHours * 60 * 60 * 1000;
    const age = now.getTime() - ann.updatedAt.getTime();
    if (age < timeoutMs) continue;

    const action = ann.escalationAction ?? 'expire';

    if (action === 'expire') {
      await db.update(announcements).set({ status: 'cancelled', updatedAt: now }).where(eq(announcements.id, ann.id));

      console.log(`[approval-escalation] expired ${ann.id} "${ann.title}" (stuck ${Math.round(age / 3600000)}h)`);
    } else if (action === 'auto_approve') {
      // Mark as scheduled/sending — dispatcher will pick it up
      await db
        .update(announcements)
        .set({ status: 'sending', approvedBy: ann.createdBy, updatedAt: now })
        .where(eq(announcements.id, ann.id));

      console.log(`[approval-escalation] auto-approved ${ann.id} "${ann.title}"`);
    } else if (action === 'escalate') {
      // Notify all org owners/admins via email (best-effort; no Resend dep in worker)
      const owners = await db.query.users.findMany({
        where: and(eq(users.orgId, ann.orgId)),
        columns: { email: true, name: true, orgRole: true },
      });

      const escalateTargets = owners.filter((u) => u.orgRole === 'org_owner' || u.orgRole === 'org_admin');
      const appUrl = webAppUrl();

      await Promise.allSettled(
        escalateTargets.map((target) =>
          sendEmail({
            to: target.email,
            subject: `⚠ Approval stuck — "${ann.title}" needs attention`,
            html: approvalStuckEmail({
              adminName: target.name ?? 'there',
              announcementTitle: ann.title,
              hoursStuck: ann.escalationTimeoutHours ?? 0,
              announcementUrl: `${appUrl}/announcements/${ann.id}`,
            }),
            text: `Hi ${target.name},\n\n"${ann.title}" has been pending approval for over ${ann.escalationTimeoutHours} hours.\n\nReview: ${appUrl}/announcements/${ann.id}`,
          }).catch((err) => console.error(`[approval-escalation] email failed for ${target.email}:`, err)),
        ),
      );

      console.log(
        `[approval-escalation] escalated ${ann.id} "${ann.title}" — notified ${escalateTargets.length} admins`,
      );
    }
  }
}
