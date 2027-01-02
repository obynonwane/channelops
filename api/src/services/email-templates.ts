import { HEADING_FONT, appName, esc, wrapEmail, type EmailTemplateOptions } from './email-layout.js';

export { esc, textToHtml, withBrandedLayout, wrapEmail } from './email-layout.js';
export type { EmailTemplateOptions };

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
    cta: { label: 'Open dashboard', url: opts.dashboardUrl },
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
`,
    cta: { label: 'Verify email', url: opts.url },
    note: `If you didn't create an account on ${an}, you can safely ignore this email.`,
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
`,
    cta: { label: 'Reset password', url: opts.url },
    note: "If you didn't request a password reset, you can safely ignore this email. Your password won't change.",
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
${spacesBlock}`,
    cta: { label: 'Accept invite', url: opts.inviteUrl },
    note: "This link expires in 7 days. If you weren't expecting this, you can safely ignore it.",
    footerText: `You received this invite from ${opts.orgName} on ${an}.`,
  });
}

export function joinRequestEmail(opts: {
  requesterName: string;
  spaceName: string;
  reviewUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: `${opts.requesterName} would like to join ${opts.spaceName}.`,
    heading: `${opts.requesterName} would like to join ${opts.spaceName}`,
    body: `<p style="margin:0 0 16px;"><strong>${esc(opts.requesterName)}</strong> asked to join the Space <strong>${esc(opts.spaceName)}</strong>. You can let them in or decline.</p>`,
    cta: { label: 'Review the request', url: opts.reviewUrl },
    note: 'They join as a viewer unless you choose another role.',
    footerText: 'You received this because you can decide who joins this Space.',
  });
}

export function joinDecisionEmail(opts: {
  spaceName: string;
  approved: boolean;
  spaceUrl: string;
  appName?: string;
  logoUrl?: string;
}): string {
  return wrapEmail({
    ...(opts.appName !== undefined && { appName: opts.appName }),
    ...(opts.logoUrl !== undefined && { logoUrl: opts.logoUrl }),
    preheader: opts.approved ? `You are in ${opts.spaceName}.` : `Your request to join ${opts.spaceName} was declined.`,
    heading: opts.approved ? `You are in ${opts.spaceName}` : `Your request to join ${opts.spaceName} was declined`,
    body: opts.approved
      ? `<p style="margin:0 0 16px;">An admin let you into <strong>${esc(opts.spaceName)}</strong>. Open it to start.</p>`
      : `<p style="margin:0 0 16px;">An admin of <strong>${esc(opts.spaceName)}</strong> declined your request. You can ask another Space, or create your own.</p>`,
    cta: { label: opts.approved ? 'Open your Space' : 'See other Spaces', url: opts.spaceUrl },
  });
}

export function approvalOooBackupEmail(opts: { backupName: string; announcementUrl: string }): string {
  return wrapEmail({
    preheader: 'An announcement is waiting for your approval.',
    heading: 'Pending approval — covering for OOO colleague',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.backupName)},</p>
<p style="margin:0 0 20px;">You are covering approval duties while a colleague is out of office. An announcement is waiting for your review.</p>`,
    cta: { label: 'Review announcement', url: opts.announcementUrl },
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
    cta: { label: 'Review now', url: opts.announcementUrl },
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
<p style="margin:0 0 20px;">The workspace owner of <strong>${esc(opts.orgName)}</strong> (<a href="mailto:${esc(opts.ownerEmail)}" style="color:#C42E14;">${esc(opts.ownerEmail)}</a>) has not logged in for more than 7 days.</p>
<p style="margin:0 0 20px;">As the most senior admin in the organisation, you can request an ownership transfer at any time from Team Settings — no action is required unless you need to make billing or ownership changes.</p>`,
    cta: { label: 'Go to Team Settings', url: opts.teamSettingsUrl },
    footerText: `You received this because you are an admin of ${opts.orgName}.`,
  });
}

export function ackOverdueEmail(opts: { announcementTitle: string; ackUrl: string; extendUrl: string }): string {
  return wrapEmail({
    preheader: `Please confirm "${opts.announcementTitle}".`,
    heading: 'Your confirmation is overdue',
    body: `
<p style="margin:0 0 16px;">We are still waiting for you to confirm this message:</p>
<p style="margin:0 0 20px;font-size:18px;font-weight:600;color:#0F0E0C;">${esc(opts.announcementTitle)}</p>
<p style="margin:0 0 20px;">Please confirm as soon as you can. It takes one click.</p>`,
    cta: { label: 'Confirm now', url: opts.ackUrl },
    secondaryLink: { prefix: 'Need more time?', label: 'Request an extension', url: opts.extendUrl },
    footerHtml: `<p style="margin:0;font-size:12px;color:#8A857E;line-height:1.6;">You received this reminder because your confirmation was requested.</p>`,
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
    ...(opts.statusCode != null ? [{ label: 'Status', value: String(opts.statusCode) }] : []),
    ...(opts.errorMessage ? [{ label: 'Error', value: opts.errorMessage }] : []),
    { label: 'Detected at', value: opts.checkedAt },
  ];
  return wrapEmail({
    preheader: `${opts.monitorName} is not responding.`,
    heading: `${opts.monitorName} is down`,
    body: `
<p style="margin:0 0 20px;">Your endpoint monitor found a problem. We will email you again when it recovers.</p>`,
    details,
    detailsTone: 'problem',
    cta: { label: `Open ${opts.monitorName}`, url: opts.monitorUrl },
    footerText: 'You received this because you are a contact for this endpoint monitor.',
  });
}

export function endpointRecoveredEmail(opts: {
  monitorName: string;
  monitorUrl: string;
  responseMs: number | null;
  recoveredAt: string;
}): string {
  const details = [
    ...(opts.responseMs != null ? [{ label: 'Response time', value: `${opts.responseMs} ms` }] : []),
    { label: 'Recovered at', value: opts.recoveredAt },
  ];
  return wrapEmail({
    preheader: `${opts.monitorName} is back online.`,
    heading: `${opts.monitorName} is back up`,
    body: `
<p style="margin:0 0 20px;">Your endpoint monitor is responding normally again.</p>`,
    details,
    detailsTone: 'good',
    cta: { label: 'View monitor', url: opts.monitorUrl },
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
    cta: { label: 'View announcement', url: opts.dashboardUrl },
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
    cta: { label: 'Open draft', url: opts.dashboardUrl },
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
    cta: { label: 'Review delivery status', url: opts.dashboardUrl },
    footerText: 'You received this because you sent this announcement.',
  });
}

export function ackReminderEmail(opts: { partnerName: string; confirmUrl: string; extendUrl: string }): string {
  return wrapEmail({
    preheader: 'One click to confirm.',
    heading: 'Please confirm you have seen our message',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.partnerName)},</p>
<p style="margin:0 0 20px;">We are still waiting for your confirmation. It takes one click.</p>`,
    cta: { label: "Confirm you've seen this", url: opts.confirmUrl },
    secondaryLink: { prefix: 'Need more time?', label: 'Request an extension', url: opts.extendUrl },
    footerHtml: `<p style="margin:0;font-size:12px;color:#8A857E;line-height:1.6;">You received this reminder because a confirmation was requested from you.</p>`,
  });
}

export function designatedContactEmail(opts: { partnerName: string }): string {
  return wrapEmail({
    preheader: 'You are now the contact for a partner.',
    heading: 'You are now a designated contact',
    body: `
<p style="margin:0 0 16px;">You have been set as the designated contact for <strong>${esc(opts.partnerName)}</strong> in ${esc(appName())}.</p>
<p style="margin:0 0 16px;">This means you will receive confirmation requests and escalations on their behalf.</p>
<p style="margin:0 0 20px;">If this is correct, you do not need to do anything. If you think this is a mistake, contact your account manager.</p>`,
    footerText: 'You received this because you were added as a designated contact.',
  });
}

export function slackInstallRequestEmail(opts: {
  senderName: string;
  workspaceName: string | null | undefined;
  installUrl: string;
}): string {
  const where = opts.workspaceName ? esc(opts.workspaceName) : 'your Slack workspace';
  return wrapEmail({
    preheader: `${opts.senderName} asked you to install ${appName()} in Slack.`,
    heading: `Please install ${appName()} in Slack`,
    body: `
<p style="margin:0 0 16px;"><strong>${esc(opts.senderName)}</strong> asked you to install the ${esc(appName())} app in <strong>${where}</strong>.</p>
<p style="margin:0 0 20px;">Only a Slack workspace admin can finish this step. You do not need a Sako account. The link works once and for 7 days.</p>`,
    cta: { label: `Install ${appName()} for Slack`, url: opts.installUrl },
    footerText: `You received this because ${opts.senderName} entered your email address.`,
  });
}

export function urgentApprovalEmail(opts: {
  adminName: string;
  announcementTitle: string;
  announcementUrl: string;
}): string {
  return wrapEmail({
    preheader: `"${opts.announcementTitle}" is waiting for your approval.`,
    heading: 'An urgent announcement needs your approval',
    body: `
<p style="margin:0 0 16px;">Hi ${esc(opts.adminName)},</p>
<p style="margin:0 0 20px;">This announcement is waiting for you:</p>
<p style="margin:0 0 20px;font-size:18px;font-weight:600;color:#0F0E0C;">${esc(opts.announcementTitle)}</p>`,
    cta: { label: 'Review and approve', url: opts.announcementUrl },
    footerText: 'You received this because you are an admin and the announcement is marked urgent.',
  });
}

export function telegramGroupConnectedEmail(opts: { groupName: string; channelUrl: string }): string {
  return wrapEmail({
    preheader: `${opts.groupName} is connected.`,
    heading: 'Your Telegram group is connected',
    body: `<p style="margin:0 0 20px;">Your Telegram invite link was accepted. <strong>${esc(opts.groupName)}</strong> is now connected to ${esc(appName())}.</p>`,
    cta: { label: 'View the channel', url: opts.channelUrl },
    footerText: 'You received this because you created the Telegram invite link.',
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
    cta: { label: 'View billing', url: opts.billingUrl },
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
    cta: { label: 'View billing', url: opts.billingUrl },
    footerText: 'You received this because you are the workspace owner.',
  });
}
