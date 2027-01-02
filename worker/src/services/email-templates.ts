import { HEADING_FONT, esc, textToHtml, wrapEmail, type EmailTemplateOptions } from './email-layout.js';

export { appName, esc, textToHtml, withBrandedLayout, wrapEmail } from './email-layout.js';
export type { EmailTemplateOptions };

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
<p style="margin:0 0 20px;font-size:18px;font-weight:600;color:#141A33;">${esc(opts.announcementTitle)}</p>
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

/** Numbers in a two-column grid of tiles (tables, not CSS grid, so every email client shows it). */
export function statTiles(stats: Array<{ value: number | string; label: string }>): string {
  const rows: string[] = [];
  for (let i = 0; i < stats.length; i += 2) {
    const tile = (st?: { value: number | string; label: string }) =>
      st
        ? `<td width="50%" style="padding:6px;"><table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#FAF9F7;border:1px solid #ECE9E4;border-radius:10px;"><tr><td align="center" style="padding:18px 8px;"><div style="font-family:${HEADING_FONT};font-size:32px;font-weight:700;color:#C42E14;line-height:1.1;">${esc(String(st.value))}</div><div style="margin-top:6px;font-size:13px;color:#6B6560;">${esc(st.label)}</div></td></tr></table></td>`
        : '<td width="50%"></td>';
    rows.push(`<tr>${tile(stats[i])}${tile(stats[i + 1])}</tr>`);
  }
  return `<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:0 0 20px;">${rows.join('')}</table>`;
}

export function scheduledReportEmail(opts: {
  reportName: string;
  frequency: 'weekly' | 'monthly';
  periodStart: string;
  periodEnd: string;
  analyticsUrl: string;
}): string {
  return wrapEmail({
    preheader: `Your ${opts.frequency} delivery report is attached.`,
    heading: `${opts.reportName}: your ${opts.frequency} delivery report`,
    body: `<p style="margin:0 0 20px;">Your report is attached to this email as a spreadsheet (CSV file).</p>`,
    details: [
      { label: 'Report', value: opts.reportName },
      { label: 'Period', value: `${opts.periodStart} to ${opts.periodEnd}` },
    ],
    cta: { label: 'See full analytics', url: opts.analyticsUrl },
    footerText: 'You received this because you are a recipient of this scheduled report.',
  });
}

export function segmentJoinedEmail(opts: { segmentName: string; count: number; partnersUrl: string }): string {
  const many = opts.count > 1;
  return wrapEmail({
    preheader: `${opts.count} new partner${many ? 's' : ''} joined ${opts.segmentName}.`,
    heading: `${opts.count} new partner${many ? 's' : ''} in ${opts.segmentName}`,
    body: `<p style="margin:0 0 20px;">${opts.count} new partner${many ? 's have' : ' has'} joined the segment <strong>${esc(opts.segmentName)}</strong>.</p>`,
    cta: { label: 'View partners', url: opts.partnersUrl },
    footerText: 'You received this because alerts are switched on for this segment.',
  });
}

export function monitorRuleFiredEmail(opts: {
  isUp: boolean;
  statusCode: number | null;
  responseTimeMs: number | null;
  monitorUrl: string;
  error: string | null | undefined;
}): string {
  return wrapEmail({
    preheader: opts.isUp ? 'The monitor is responding.' : 'The monitor is not responding.',
    heading: opts.isUp ? 'A monitor rule fired: service is up' : 'A monitor rule fired: service is down',
    body: `<p style="margin:0 0 20px;">One of your monitor rules matched.</p>`,
    details: [
      { label: 'Status', value: opts.isUp ? 'Up' : 'Down' },
      { label: 'Response code', value: opts.statusCode != null ? String(opts.statusCode) : 'none' },
      { label: 'Response time', value: opts.responseTimeMs != null ? `${opts.responseTimeMs} ms` : 'none' },
      ...(opts.error ? [{ label: 'Error', value: opts.error }] : []),
    ],
    detailsTone: opts.isUp ? 'good' : 'problem',
    cta: { label: 'Open the monitor', url: opts.monitorUrl },
    footerText: 'You received this because you are a contact for this monitor rule.',
  });
}

export function escalationEmail(opts: { subject: string; text: string; announcementUrl: string }): string {
  return wrapEmail({
    preheader: 'Some partners have not confirmed yet.',
    heading: opts.subject,
    body: textToHtml(opts.text),
    cta: { label: 'See who has not confirmed', url: opts.announcementUrl },
    footerText: 'You received this because you are an escalation contact for this announcement.',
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
