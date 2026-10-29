import { and, eq, or, isNotNull } from 'drizzle-orm';
import { createDb, users, orgs } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';

const APP_NAME = () => process.env['APP_NAME'] ?? 'ChannelOps';
const APP_URL = () => process.env['APP_URL'] ?? 'https://app.channelops.io';

/** Sends a plain notification email to all org_owner + org_admin users in the org. */
export async function notifyOrgAdmins(
  orgId: string,
  subject: string,
  bodyText: string,
): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { name: true, displayName: true },
  });

  const admins = await db.select({ email: users.email, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.orgId, orgId),
        or(eq(users.orgRole, 'org_owner'), eq(users.orgRole, 'org_admin')),
        isNotNull(users.email),
      )
    );

  if (admins.length === 0) return;

  const orgName = org?.displayName ?? org?.name ?? APP_NAME();
  const fromEmail = process.env['EMAIL_FROM'] ?? `noreply@${APP_NAME().toLowerCase().replace(/\s+/g, '')}.io`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0F0E0C;background:#fff}
  .header{border-bottom:1px solid #E5E3DF;padding-bottom:16px;margin-bottom:24px;font-weight:700;font-size:16px}
  .body{line-height:1.7;font-size:15px;white-space:pre-wrap}
  .footer{border-top:1px solid #E5E3DF;margin-top:32px;padding-top:16px;font-size:12px;color:#888}
  a{color:#C84000}
</style>
</head>
<body>
  <div class="header">${orgName}</div>
  <div class="body">${bodyText.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
  <div class="footer"><p>You received this notification because you are an administrator of ${orgName}. <a href="${APP_URL()}">Open dashboard</a></p></div>
</body>
</html>`;

  await Promise.allSettled(
    admins.map(admin =>
      sendEmail({ to: admin.email, subject, html, text: bodyText, from: fromEmail })
        .catch(() => { /* don't let email failures break main flow */ })
    )
  );
}
