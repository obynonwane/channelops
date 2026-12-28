import { sendEmail } from './mailer.js';
import { inviteEmail } from './email-templates.js';
import { getAppName, getLogoUrl } from '../db/lib/system-settings.js';
import { webAppUrl } from '../lib/web-url.js';

export async function sendInviteEmail(opts: {
  to: string;
  orgName: string;
  inviterName: string;
  spaces: Array<{ name: string; role: string }>;
  token: string;
  fromEmail?: string;
  fromName?: string;
  fromProvider?: string | undefined;
  /** The organisation, named as the tenant when the invite goes out from its own sending domain. */
  orgId?: string;
}) {
  const inviteUrl = `${webAppUrl('http://localhost:3000')}/invite/${opts.token}`;
  const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);

  const html = inviteEmail({
    inviterName: opts.inviterName,
    orgName: opts.orgName,
    spaces: opts.spaces,
    inviteUrl,
    appName: an,
    ...(logo && { logoUrl: logo }),
  });

  await sendEmail(
    {
      to: opts.to,
      subject: `You've been invited to join ${opts.orgName} on ${an}`,
      html,
      text: `${opts.inviterName} invited you to join ${opts.orgName}.\n\nAccept your invite: ${inviteUrl}\n\nThis link expires in 7 days.`,
      ...(opts.fromEmail && { from: opts.fromEmail }),
      ...(opts.fromName && { fromName: opts.fromName }),
    },
    { provider: opts.fromProvider, ...(opts.fromProvider && opts.orgId && { tenant: opts.orgId }) },
  );
}
