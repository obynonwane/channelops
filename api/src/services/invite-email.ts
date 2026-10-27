// Sends invite emails via Resend.
// If RESEND_API_KEY is not set, the invite link is logged to stdout (dev mode).

const FROM = process.env['EMAIL_FROM'] ?? 'invites@channelops.io';
const APP_URL = process.env['APP_URL'] ?? 'http://localhost:3000';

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
}) {
  const link = `${APP_URL}/invite/${opts.token}`;

  const apiKey = process.env['RESEND_API_KEY'];
  if (!apiKey) {
    console.log(`[invite] no RESEND_API_KEY — invite link for ${opts.to}: ${link}`);
    return;
  }

  const spaceRows = opts.spaces
    .map(s => `<li><strong>${s.name}</strong> &mdash; ${humanRole(s.role)}</li>`)
    .join('');

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;color:#0F0E0C;padding:32px;max-width:520px;">
  <p style="margin:0 0 20px;">
    <strong>${opts.inviterName}</strong> invited you to join
    <strong>${opts.orgName}</strong> on ChannelOps.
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

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM,
      to: [opts.to],
      subject: `You've been invited to join ${opts.orgName} on ChannelOps`,
      html,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error('[invite] Resend error:', body);
    throw new Error('Failed to send invite email');
  }
}
