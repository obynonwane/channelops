import { sendEmail } from './mailer.js';

const ROLE_LABELS: Record<string, string> = {
  space_admin: 'Admin',
  space_operator: 'Operator',
  space_drafter: 'Drafter',
  space_viewer: 'Viewer',
  org_admin: 'Org Admin',
};

function humanRole(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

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
  const link = `${baseUrl}/invite/${opts.token}`;

  const spaceRows = opts.spaces
    .map(s => `<li><strong>${s.name}</strong> &mdash; ${humanRole(s.role)}</li>`)
    .join('');

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;color:#0F0E0C;padding:32px;max-width:520px;">
  <p style="margin:0 0 20px;">
    <strong>${opts.inviterName}</strong> invited you to join
    <strong>${opts.orgName}</strong> on ${process.env['APP_NAME'] ?? 'ChannelOps'}.
  </p>
  ${opts.spaces.length > 0 ? `
  <p style="margin:0 0 8px;font-size:14px;color:#6B6560;">You'll have access to:</p>
  <ul style="margin:0 0 24px;padding-left:20px;font-size:14px;">
    ${spaceRows}
  </ul>` : ''}
  <a href="${link}"
     style="display:inline-block;background:#C84000;color:white;padding:12px 24px;
            border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
    Accept invite
  </a>
  <p style="margin:24px 0 0;font-size:12px;color:#A09A93;">
    This link expires in 7 days. If you weren't expecting this, you can safely ignore it.
  </p>
</body>
</html>`;

  await sendEmail({
    to: opts.to,
    subject: `You've been invited to join ${opts.orgName} on ${process.env['APP_NAME'] ?? 'ChannelOps'}`,
    html,
    ...(opts.fromEmail && { from: opts.fromEmail }),
    ...(opts.fromName && { fromName: opts.fromName }),
  });
}
