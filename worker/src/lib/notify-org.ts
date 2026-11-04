import { and, eq, or, isNotNull } from 'drizzle-orm';
import { createDb, users, orgs } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { wrapEmail } from '../services/email-templates.js';

/** Sends a branded notification email to all org_owner + org_admin users in the org. */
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

  const orgName = org?.displayName ?? org?.name ?? (process.env['APP_NAME'] ?? 'ChannelOps');
  const appName = process.env['APP_NAME'] ?? 'ChannelOps';

  // Use first paragraph as heading (up to first newline), rest as body
  const [firstLine, ...rest] = bodyText.split('\n');
  const heading = firstLine ?? subject;
  const bodyLines = rest.filter(l => l.trim()).join('\n');
  const bodyHtml = [heading, ...bodyLines ? [bodyLines] : []]
    .map(line => `<p style="margin:0 0 16px;">${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
    .join('');

  const html = wrapEmail({
    appName,
    heading,
    body: bodyLines
      ? bodyLines.split('\n\n').map(p => `<p style="margin:0 0 16px;">${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('')
      : '',
    footerText: `You received this notification because you are an administrator of ${orgName}.`,
  });

  await Promise.allSettled(
    admins.map(admin =>
      sendEmail({ to: admin.email, subject, html, text: bodyText })
        .catch(() => { /* don't let email failures break main flow */ })
    )
  );
}
