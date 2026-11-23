import { webAppUrl } from '../lib/web-app-url.js';

/**
 * Branded email template builder for the worker process.
 * Mirrors the layout from api/src/services/email-templates.ts so both apps
 * emit visually consistent emails without a shared package dependency.
 */

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function appName(): string {
  return process.env['APP_NAME'] ?? 'ChannelOps';
}

function appUrl(): string {
  return webAppUrl();
}

export interface EmailTemplateOptions {
  appName?: string;
  logoUrl?: string;
  preheader?: string;
  heading: string;
  body: string;
  cta?: { label: string; url: string };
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
  const logo = opts.logoUrl ?? (process.env['APP_LOGO_URL'] ?? '');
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
