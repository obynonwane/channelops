import { eq, sql, lt, and, isNotNull } from 'drizzle-orm';
import { createDb, users, orgs } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { ownerInactiveEmail } from '../lib/email-templates.js';
import { webAppUrl } from '../lib/web-app-url.js';

const APP_NAME = process.env['APP_NAME'] ?? 'ChannelOps';
const APP_URL = webAppUrl('http://localhost:3000');

export async function processOwnerSuccession(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // Find org owners who haven't logged in for 7+ days
  const inactiveOwners = await db
    .select({
      userId:    users.id,
      userEmail: users.email,
      userName:  users.name,
      orgId:     users.orgId,
      orgName:   orgs.name,
      lastLogin: users.lastLoginAt,
    })
    .from(users)
    .innerJoin(orgs, eq(orgs.id, users.orgId))
    .where(
      and(
        eq(users.orgRole, 'org_owner'),
        isNotNull(users.lastLoginAt),
        lt(users.lastLoginAt, sevenDaysAgo),
      )
    );

  for (const owner of inactiveOwners) {
    // Find the oldest admin in that org (fallback candidate)
    const admins = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(
        and(
          eq(users.orgId, owner.orgId!),
          eq(users.orgRole, 'org_admin'),
        )
      )
      .orderBy(sql`created_at ASC`)
      .limit(1);

    const admin = admins[0];
    if (!admin) continue;

    // Notify the oldest admin — do not auto-transfer, just alert
    await sendEmail({
      to: admin.email,
      subject: `[Action may be needed] ${APP_NAME} — ${owner.orgName} owner inactive for 7 days`,
      html: ownerInactiveEmail({
        adminName: admin.name ?? 'there',
        ownerEmail: owner.userEmail,
        orgName: owner.orgName,
        teamSettingsUrl: `${APP_URL}/settings/team`,
      }),
      text: `Hi ${admin.name},\n\nThe owner of ${owner.orgName} (${owner.userEmail}) has not logged in for 7+ days.\n\nManage team: ${APP_URL}/settings/team`,
    }).catch(err => console.error(`[owner-succession] email failed for org ${owner.orgId}:`, err));
  }

  console.log(`[owner-succession] checked ${inactiveOwners.length} inactive owner(s)`);
}
