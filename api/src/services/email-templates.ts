/**
 * Branded email template builder.
 * All transactional emails go through wrapEmail() so they share one consistent design.
 *
 * Layout: white card (max 560px) on warm off-white, burnt-orange accent line under header.
 * Intentionally table-based for broad email-client compatibility.
 */

import { webAppUrl } from '../lib/web-url.js';
function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function appName(): string {
  return process.env['APP_NAME'] ?? 'ChannelOps';
}

function appUrl(): string {
  return webAppUrl('https://app.channelops.io');
}

export interface EmailTemplateOptions {
  /** Platform display name — overrides the APP_NAME env var when provided */
  appName?: string;
  /** Logo image URL — when set, renders an <img> in the header instead of text */
  logoUrl?: string;
  /** Short preview text shown in inbox before the email is opened */
  preheader?: string;
  /** Bold heading rendered at the top of the card body */
  heading: string;
  /**
   * Inner HTML for the card body — may include <p>, <strong>, <ul>, <a> etc.
   * Escape user-supplied strings with esc() before inserting.
   */
  body: string;
  /** Optional primary CTA button */
  cta?: { label: string; url: string };
  /** Footer note — defaults to "You received this from <appName>." */
  footerText?: string;
}

function ctaButton(label: string, url: string): string {
  return `
<table width="100%" cellpadding="0" cellspacing="0" role="presentation">
  <tr><td style="padding:4px 0 24px;">
    <a href="${url}" style="display:inline-block;background:#C84000;color:#ffffff;padding:13px 28px;border-radius:8px;text-decoration:none;font-weight:600;font-size:15px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">${esc(label)}</a>
  </td></tr>
</table>`;
}

export function wrapEmail(opts: EmailTemplateOptions): string {
  const name = opts.appName ?? appName();
  const logo = opts.logoUrl ?? process.env['APP_LOGO_URL'] ?? '';
  const url = appUrl();
  const footer = opts.footerText ?? `You received this from ${name}.`;

  const logoHtml = logo
    ? `<img src="${logo}" alt="${esc(name)}" height="36" style="height:36px;max-width:200px;width:auto;object-fit:contain;display:block;border:0;">`
    : `<span style="font-size:18px;font-weight:700;color:#0F0E0C;letter-spacing:-0.02em;">${esc(name)}</span>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
</head>
<body style="margin:0;padding:0;background:#F7F6F3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  ${opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${esc(opts.preheader)} &zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>` : ''}
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F7F6F3;padding:40px 16px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">

        <tr>
          <td style="padding:28px 36px 22px;border-bottom:3px solid #C84000;">
            ${logoHtml}
          </td>
        </tr>

        <tr>
          <td style="padding:32px 36px 8px;">
            <h1 style="margin:0 0 20px;font-size:22px;font-weight:700;color:#0F0E0C;letter-spacing:-0.02em;line-height:1.3;">${esc(opts.heading)}</h1>
            <div style="font-size:15px;color:#0F0E0C;line-height:1.65;">
              ${opts.body}
            </div>
            ${opts.cta ? ctaButton(opts.cta.label, opts.cta.url) : ''}
          </td>
        </tr>

        <tr>
          <td style="padding:20px 36px 24px;border-top:1px solid #E8E5E0;background:#F7F6F3;">
            <p style="margin:0;font-size:12px;color:#94A3B8;line-height:1.6;">${esc(footer)} &bull; <a href="${url}" style="color:#94A3B8;text-decoration:underline;">Open dashboard</a></p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Individual templates ────────────────────────────────────────────────────

export function welcomeEmail(opts: { name: string; dashboardUrl: string; appName: string; logoUrl?: string }): string {
  const { appName: an } = opts;
  return wrapEmail({
    appName: an,
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: 'Your workspace is ready — start sending announcements.',
    heading: `Welcome to ${esc(an)}, ${esc(opts.name)}!`,
    body: `
<p style="margin:0 0 16px;">Your account and workspace are all set up.</p>
<p style="margin:0 0 16px;">With ${esc(an)} you can write a message once and deliver it to every partner across Slack, Teams, Telegram, WhatsApp, Email, and more — then track every confirmation from one place.</p>
<p style="margin:0 0 20px;">Check your inbox for a separate email to verify your address. You can explore the dashboard in the meantime.</p>`,
    cta: { label: 'Open dashboard →', url: opts.dashboardUrl },
    footerText: `You received this because you created an account on ${an}.`,
  });
}

export function verificationEmail(opts: { name: string; url: string; appName: string; logoUrl?: string }): string {
  const { appName: an } = opts;
  return wrapEmail({
    appName: an,
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: 'Confirm your email to activate your account.',
    heading: 'Confirm your email address',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.name)},</p>
<p style="margin:0 0 20px;">Click the button below to verify your email and activate your ${esc(an)} account. This link expires in <strong>24 hours</strong>.</p>
<p style="margin:20px 0 0;font-size:13px;color:#6B6560;">If you didn't create an account on ${esc(an)}, you can safely ignore this email.</p>`,
    cta: { label: 'Verify email →', url: opts.url },
    footerText: `You received this because you signed up for ${an}.`,
  });
}

export function passwordResetEmail(opts: { name: string; url: string; appName?: string; logoUrl?: string }): string {
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: 'Reset your password — link expires in 1 hour.',
    heading: 'Reset your password',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.name)},</p>
<p style="margin:0 0 20px;">We received a request to reset your password. Click the button below to choose a new one. The link expires in <strong>1 hour</strong>.</p>
<p style="margin:20px 0 0;font-size:13px;color:#6B6560;">If you didn't request a password reset, you can safely ignore this email — your password won't change.</p>`,
    cta: { label: 'Reset password →', url: opts.url },
    footerText: 'You received this because a password reset was requested for your account.',
  });
}

export function inviteEmail(opts: {
  inviterName: string;
  orgName: string;
  spaces: Array<{ name: string; role: string }>;
  inviteUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  const an = opts.appName ?? appName();
  const roleLabel: Record<string, string> = {
    space_admin: 'Admin',
    space_operator: 'Operator',
    space_drafter: 'Drafter',
    space_viewer: 'Viewer',
    org_admin: 'Org Admin',
  };
  const spacesBlock =
    opts.spaces.length > 0
      ? `
<p style="margin:0 0 8px;font-size:14px;color:#6B6560;">You'll have access to:</p>
<ul style="margin:0 0 20px;padding-left:20px;font-size:14px;color:#0F0E0C;">
  ${opts.spaces.map((s) => `<li style="margin-bottom:4px;"><strong>${esc(s.name)}</strong> &mdash; ${esc(roleLabel[s.role] ?? s.role)}</li>`).join('')}
</ul>`
      : '';
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `${opts.inviterName} invited you to join ${opts.orgName}.`,
    heading: `You're invited to join ${opts.orgName}`,
    body: `
<p style="margin:0 0 16px;"><strong>${esc(opts.inviterName)}</strong> has invited you to collaborate on ${esc(an)}.</p>
${spacesBlock}
<p style="margin:0 0 4px;font-size:13px;color:#6B6560;">This link expires in 7 days. If you weren't expecting this, you can safely ignore it.</p>`,
    cta: { label: 'Accept invite →', url: opts.inviteUrl },
    footerText: `You received this invite from ${opts.orgName} on ${an}.`,
  });
}

export function approvalOooBackupEmail(opts: { backupName: string; announcementUrl: string }): string {
  return wrapEmail({
    preheader: 'An announcement is waiting for your approval.',
    heading: 'Pending approval — covering for OOO colleague',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.backupName)},</p>
<p style="margin:0 0 20px;">You are covering approval duties while a colleague is out of office. An announcement is waiting for your review.</p>`,
    cta: { label: 'Review announcement →', url: opts.announcementUrl },
    footerText: 'You received this because you are a designated approval backup.',
  });
}

export function approvalStuckEmail(opts: {
  adminName: string;
  announcementTitle: string;
  hoursStuck: number;
  announcementUrl: string;
}): string {
  return wrapEmail({
    preheader: `"${opts.announcementTitle}" has been pending for over ${opts.hoursStuck} hours.`,
    heading: 'Announcement needs your attention',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.adminName)},</p>
<p style="margin:0 0 20px;">The announcement <strong>"${esc(opts.announcementTitle)}"</strong> has been waiting for approval for over <strong>${opts.hoursStuck} hours</strong>.</p>
<p style="margin:0 0 20px;">Please review it to keep things moving — or update the escalation rules in your space settings if you'd prefer automatic handling.</p>`,
    cta: { label: 'Review now →', url: opts.announcementUrl },
    footerText: 'You received this because you are an admin of the organisation that owns this announcement.',
  });
}

export function ownerInactiveEmail(opts: {
  adminName: string;
  ownerEmail: string;
  orgName: string;
  teamSettingsUrl: string;
}): string {
  return wrapEmail({
    preheader: `The owner of ${opts.orgName} has been inactive for 7 days.`,
    heading: 'Owner has been inactive for 7 days',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.adminName)},</p>
<p style="margin:0 0 20px;">The workspace owner of <strong>${esc(opts.orgName)}</strong> (<a href="mailto:${esc(opts.ownerEmail)}" style="color:#C84000;">${esc(opts.ownerEmail)}</a>) has not logged in for more than 7 days.</p>
<p style="margin:0 0 20px;">As the most senior admin in the organisation, you can request an ownership transfer at any time from Team Settings — no action is required unless you need to make billing or ownership changes.</p>`,
    cta: { label: 'Go to Team Settings →', url: opts.teamSettingsUrl },
    footerText: `You received this because you are an admin of ${opts.orgName}.`,
  });
}

export function ackOverdueEmail(opts: { announcementTitle: string; ackUrl: string; extendUrl: string }): string {
  return wrapEmail({
    preheader: `Reminder: your acknowledgment for "${opts.announcementTitle}" is overdue.`,
    heading: 'Action required: acknowledgment overdue',
    body: `
<p style="margin:0 0 16px;">This is a reminder that your acknowledgment is overdue for:</p>
<p style="margin:0 0 20px;font-size:17px;font-weight:600;color:#0F0E0C;">"${esc(opts.announcementTitle)}"</p>
<p style="margin:0 0 20px;">Please confirm receipt as soon as possible. If you need more time, you can request an extension below.</p>
<p style="margin:20px 0 0;font-size:13px;">Need more time? <a href="${opts.extendUrl}" style="color:#C84000;text-decoration:underline;">Request an extension</a></p>`,
    cta: { label: 'Confirm receipt →', url: opts.ackUrl },
    footerText: 'You received this reminder because an acknowledgment was requested.',
  });
}

export function endpointDownEmail(opts: {
  monitorName: string;
  monitorUrl: string;
  statusCode: number | null;
  errorMessage: string | null;
  checkedAt: string;
}): string {
  const details = [
    opts.statusCode != null ? `<strong>Status:</strong> ${opts.statusCode}` : null,
    opts.errorMessage ? `<strong>Error:</strong> ${esc(opts.errorMessage)}` : null,
    `<strong>Detected at:</strong> ${esc(opts.checkedAt)}`,
  ]
    .filter(Boolean)
    .join('<br>');
  return wrapEmail({
    preheader: `${opts.monitorName} is not responding.`,
    heading: `⚠ ${opts.monitorName} is DOWN`,
    body: `
<p style="margin:0 0 16px;">Your endpoint monitor detected a failure:</p>
<div style="background:#FFF5F5;border:1px solid #FED7D7;border-radius:8px;padding:16px 20px;margin:0 0 20px;font-size:14px;line-height:1.7;">
  ${details}
</div>
<p style="margin:0 0 20px;font-size:14px;color:#6B6560;">You'll receive another email when the endpoint recovers.</p>`,
    cta: { label: `Check ${esc(opts.monitorName)} →`, url: opts.monitorUrl },
    footerText: 'You received this because you are a contact for this endpoint monitor.',
  });
}

export function endpointRecoveredEmail(opts: {
  monitorName: string;
  monitorUrl: string;
  responseMs: number | null;
  recoveredAt: string;
}): string {
  return wrapEmail({
    preheader: `${opts.monitorName} is back online.`,
    heading: `✓ ${opts.monitorName} is back UP`,
    body: `
<p style="margin:0 0 16px;">Your endpoint monitor is responding normally again.</p>
<div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:8px;padding:16px 20px;margin:0 0 20px;font-size:14px;line-height:1.7;">
  ${opts.responseMs != null ? `<strong>Response time:</strong> ${opts.responseMs} ms<br>` : ''}<strong>Recovered at:</strong> ${esc(opts.recoveredAt)}
</div>`,
    cta: { label: `View monitor →`, url: opts.monitorUrl },
    footerText: 'You received this because you are a contact for this endpoint monitor.',
  });
}

export function announcementApprovedEmail(opts: {
  submitterName: string;
  announcementTitle: string;
  dashboardUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `"${opts.announcementTitle}" has been approved and queued for delivery.`,
    heading: 'Your announcement has been approved',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.submitterName)},</p>
<p style="margin:0 0 20px;">Your announcement <strong>"${esc(opts.announcementTitle)}"</strong> has been approved and is now queued for delivery to your partner network.</p>
<p style="margin:0 0 20px;">You'll be able to track delivery status and confirmations from the dashboard.</p>`,
    cta: { label: 'View announcement →', url: opts.dashboardUrl },
    footerText: 'You received this because you submitted this announcement for approval.',
  });
}

export function announcementRejectedEmail(opts: {
  submitterName: string;
  announcementTitle: string;
  reviewerName: string;
  note: string | null | undefined;
  dashboardUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  const noteBlock = opts.note
    ? `<div style="background:#FFF5F5;border:1px solid #FED7D7;border-radius:8px;padding:16px 20px;margin:0 0 20px;font-size:14px;line-height:1.7;"><strong>Reviewer note:</strong><br>${esc(opts.note)}</div>`
    : '';
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `"${opts.announcementTitle}" needs revisions before it can be sent.`,
    heading: 'Your announcement was returned for revisions',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.submitterName)},</p>
<p style="margin:0 0 20px;"><strong>${esc(opts.reviewerName)}</strong> reviewed your announcement <strong>"${esc(opts.announcementTitle)}"</strong> and returned it to drafts for revisions.</p>
${noteBlock}
<p style="margin:0 0 20px;">Open the dashboard to edit and resubmit when it's ready.</p>`,
    cta: { label: 'Open draft →', url: opts.dashboardUrl },
    footerText: 'You received this because you submitted this announcement for approval.',
  });
}

export function deliveryFailureSummaryEmail(opts: {
  submitterName: string;
  announcementTitle: string;
  failedCount: number;
  totalCount: number;
  dashboardUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  const pct = Math.round((opts.failedCount / opts.totalCount) * 100);
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `${opts.failedCount} of ${opts.totalCount} channels failed to receive "${opts.announcementTitle}".`,
    heading: 'Delivery failures — action may be needed',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.submitterName)},</p>
<p style="margin:0 0 20px;">Your announcement <strong>"${esc(opts.announcementTitle)}"</strong> was delivered, but <strong>${opts.failedCount} of ${opts.totalCount} channels (${pct}%)</strong> reported delivery failures.</p>
<p style="margin:0 0 20px;">Common causes include expired tokens, rate limits, or platform outages. Open the dashboard to review which channels failed and retry if needed.</p>`,
    cta: { label: 'Review delivery status →', url: opts.dashboardUrl },
    footerText: 'You received this because you sent this announcement.',
  });
}

export function planChangedEmail(opts: {
  recipientName: string;
  newPlan: string;
  period: 'monthly' | 'annual';
  billingUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  const planLabel = opts.newPlan.charAt(0).toUpperCase() + opts.newPlan.slice(1);
  const periodLabel = opts.period === 'annual' ? 'annual' : 'monthly';
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `You're now on the ${planLabel} plan.`,
    heading: `Welcome to ${planLabel}`,
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.recipientName)},</p>
<p style="margin:0 0 20px;">Your subscription has been activated. You're now on the <strong>${esc(planLabel)} plan</strong> (${periodLabel} billing).</p>
<p style="margin:0 0 20px;">Your new limits and features are live immediately — no restart needed.</p>`,
    cta: { label: 'View billing →', url: opts.billingUrl },
    footerText: 'You received this because you are the workspace owner.',
  });
}

export function planCancelledEmail(opts: {
  recipientName: string;
  planName: string;
  billingUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  const planLabel = opts.planName.charAt(0).toUpperCase() + opts.planName.slice(1);
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `Your ${planLabel} subscription has been cancelled.`,
    heading: 'Subscription cancelled',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.recipientName)},</p>
<p style="margin:0 0 20px;">Your <strong>${esc(planLabel)}</strong> subscription has been cancelled. Your account has been moved back to the trial tier — sending is now paused.</p>
<p style="margin:0 0 20px;">If this was a mistake, you can resubscribe at any time from billing settings.</p>`,
    cta: { label: 'View billing →', url: opts.billingUrl },
    footerText: 'You received this because you are the workspace owner.',
  });
}
