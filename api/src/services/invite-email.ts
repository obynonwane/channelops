import { sendEmail } from './mailer.js';
import { inviteEmail } from './email-templates.js';
import { getAppName } from '../db/lib/system-settings.js';

export async function sendInviteEmail(opts: {
  to: string;
  orgName: string;
  inviterName: string;
  spaces: Array<{ name: string; role: string }>;
  token: string;
  baseUrl?: string;
  fromEmail?: string;
  fromName?: string;
}) {
  const baseUrl = opts.baseUrl ?? process.env['APP_URL'] ?? 'http://localhost:3000';
  const inviteUrl = `${baseUrl}/invite/${opts.token}`;
  const an = await getAppName();

  const html = inviteEmail({
    inviterName: opts.inviterName,
    orgName: opts.orgName,
    spaces: opts.spaces,
    inviteUrl,
    appName: an,
  });

  await sendEmail({
    to: opts.to,
    subject: `You've been invited to join ${opts.orgName} on ${an}`,
    html,
    text: `${opts.inviterName} invited you to join ${opts.orgName}.\n\nAccept your invite: ${inviteUrl}\n\nThis link expires in 7 days.`,
    ...(opts.fromEmail && { from: opts.fromEmail }),
    ...(opts.fromName && { fromName: opts.fromName }),
  });
}
