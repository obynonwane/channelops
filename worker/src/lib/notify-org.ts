import { and, eq, inArray, or, isNotNull } from 'drizzle-orm';
import { createDb, users, orgs, notificationPreferences } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { wrapEmail } from '../services/email-templates.js';

/** The notification events an admin can switch off on the notifications page. */
export type NotifyEvent = 'send_failed' | 'channel_disconnected' | 'reminder_deadline';

export type NotifyOptions = {
  /** Ignore the saved preferences: for notices an admin must not be able to switch off. */
  mandatory?: boolean;
  /** People who are not admins but must be told as well, such as the person paying for a held send. */
  alsoUserIds?: string[];
};

/**
 * Sends a branded notification email to all org_owner + org_admin users in the org. With an event, an admin who has
 * saved their notification preferences without that event is left out; one who never saved any still gets it.
 */
export async function notifyOrgAdmins(
  orgId: string,
  subject: string,
  bodyText: string,
  event?: NotifyEvent,
  options: NotifyOptions = {},
): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { name: true, displayName: true },
  });

  const admins = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.orgId, orgId),
        or(
          eq(users.orgRole, 'org_owner'),
          eq(users.orgRole, 'org_admin'),
          options.alsoUserIds?.length ? inArray(users.id, options.alsoUserIds) : undefined,
        ),
        isNotNull(users.email),
      ),
    );

  const recipients = event && !options.mandatory ? await optedIn(db, orgId, admins, event) : admins;
  if (recipients.length === 0) return;

  const orgName = org?.displayName ?? org?.name ?? process.env['APP_NAME'] ?? 'ChannelOps';
  const appName = process.env['APP_NAME'] ?? 'ChannelOps';
  const logoUrl = process.env['APP_LOGO_URL'] ?? '';

  // Use first paragraph as heading (up to first newline), rest as body
  const [firstLine, ...rest] = bodyText.split('\n');
  const heading = firstLine ?? subject;
  const bodyLines = rest.filter((l) => l.trim()).join('\n');

  const html = wrapEmail({
    appName,
    ...(logoUrl && { logoUrl }),
    heading,
    body: bodyLines
      ? bodyLines
          .split('\n\n')
          .map((p) => `<p style="margin:0 0 16px;">${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
          .join('')
      : '',
    footerText: `You received this notification because you are an administrator of ${orgName}.`,
  });

  await Promise.allSettled(
    recipients.map((admin) =>
      sendEmail({ to: admin.email, subject, html, text: bodyText }).catch(() => {
        /* don't let email failures break main flow */
      }),
    ),
  );
}

/** Admins who have not switched the event off. If the preferences cannot be read, everyone: an alert is not worth losing. */
async function optedIn<T extends { id: string }>(
  db: ReturnType<typeof createDb>,
  orgId: string,
  admins: T[],
  event: NotifyEvent,
): Promise<T[]> {
  if (admins.length === 0) return [];
  try {
    const saved = await db.query.notificationPreferences.findMany({
      where: and(
        eq(notificationPreferences.orgId, orgId),
        inArray(
          notificationPreferences.userId,
          admins.map((a) => a.id),
        ),
      ),
      columns: { userId: true, emailOn: true },
    });
    const optedOut = new Set(saved.filter((p) => !p.emailOn.includes(event)).map((p) => p.userId));
    return admins.filter((a) => !optedOut.has(a.id));
  } catch (err) {
    console.error('[notify-org] could not read notification preferences; notifying every admin:', err);
    return admins;
  }
}
