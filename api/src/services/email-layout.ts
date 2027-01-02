/**
 * Branded email template builder.
 * All transactional emails go through wrapEmail() so they share one consistent design.
 *
 * Layout: white card (max 600px) on warm off-white, Signal coral accent line under header.
 * Intentionally table-based for broad email-client compatibility.
 */

import { webAppUrl } from '../lib/web-url.js';
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function appName(): string {
  return process.env['APP_NAME'] ?? 'Sako';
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
  /** Facts shown in a panel under the body (label, value). Values are escaped. */
  details?: Array<{ label: string; value: string }>;
  /** Colour of the details panel: neutral (default), a problem, or good news. */
  detailsTone?: 'neutral' | 'problem' | 'good';
  /** Optional primary CTA button */
  cta?: { label: string; url: string };
  /** Small print under the button (for example "ignore this if it was not you"). Escaped. */
  note?: string;
  /** A quieter link under the button, for example "Need more time? Request an extension". */
  secondaryLink?: { prefix: string; label: string; url: string };
  /** Leave the logo or name row out. */
  hideHeader?: boolean;
  /** Trusted HTML that replaces the footer, for mail sent on an organisation's behalf. */
  footerHtml?: string;
  /** Footer note — defaults to "You received this from <appName>." */
  footerText?: string;
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
export const HEADING_FONT = FONT;

function ctaButton(label: string, url: string): string {
  return `
<table cellpadding="0" cellspacing="0" role="presentation" style="margin:8px 0 6px;">
  <tr><td align="center" bgcolor="#141A33" style="border-radius:8px;background:#141A33;">
    <a href="${esc(url)}" style="display:inline-block;background:#141A33;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:600;font-size:16px;line-height:1.2;font-family:${FONT};">${esc(label)}</a>
  </td></tr>
</table>
<p style="margin:14px 0 24px;font-size:12px;line-height:1.5;color:#8A857E;">Button not working? Copy this link into your browser:<br><a href="${esc(url)}" style="color:#8A857E;word-break:break-all;">${esc(url)}</a></p>`;
}

const PANEL = {
  neutral: 'background:#FAF9F7;border:1px solid #ECE9E4;',
  problem: 'background:#FFF5F5;border:1px solid #FED7D7;',
  good: 'background:#F0FDF4;border:1px solid #86EFAC;',
};

function detailsPanel(rows: Array<{ label: string; value: string }>, tone: keyof typeof PANEL): string {
  const cells = rows
    .map(
      (r) =>
        `<tr><td style="padding:6px 16px 6px 0;font-size:13px;color:#8A857E;white-space:nowrap;vertical-align:top;">${esc(r.label)}</td><td style="padding:6px 0;font-size:14px;color:#141A33;font-weight:600;">${esc(r.value)}</td></tr>`,
    )
    .join('');
  return `
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:0 0 24px;${PANEL[tone]}border-radius:10px;">
  <tr><td style="padding:12px 20px;"><table cellpadding="0" cellspacing="0" role="presentation">${cells}</table></td></tr>
</table>`;
}

function brandMark(name: string, logo: string): string {
  if (logo) {
    return `<img src="${esc(logo)}" alt="${esc(name)}" height="32" style="height:32px;max-width:200px;width:auto;object-fit:contain;display:block;border:0;">`;
  }
  if (name === 'Sako') {
    return `<img src="${esc(appUrl())}/brand/sako-logo-email.png" alt="Sako" height="32" style="height:32px;width:auto;display:block;border:0;">`;
  }
  return `<span style="font-size:18px;font-weight:700;color:#141A33;letter-spacing:-0.02em;font-family:${FONT};"><span style="display:inline-block;width:10px;height:10px;background:#FF5A3C;border-radius:3px;margin-right:9px;"></span>${esc(name)}</span>`;
}

function preheaderHtml(preheader: string | undefined): string {
  if (!preheader) return '';
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${esc(preheader)} &zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>`;
}

function afterCta(opts: EmailTemplateOptions): string {
  const link = opts.secondaryLink;
  const second = link
    ? `<p style="margin:0 0 24px;font-size:14px;line-height:1.55;color:#6B6560;">${esc(link.prefix)} <a href="${esc(link.url)}" style="color:#C42E14;text-decoration:underline;">${esc(link.label)}</a></p>`
    : '';
  const note = opts.note
    ? `<p style="margin:0 0 24px;font-size:13px;line-height:1.55;color:#6B6560;">${esc(opts.note)}</p>`
    : '';
  return second + note;
}

function cardContent(opts: EmailTemplateOptions): string {
  const panel =
    opts.details && opts.details.length > 0 ? detailsPanel(opts.details, opts.detailsTone ?? 'neutral') : '';
  const button = opts.cta ? ctaButton(opts.cta.label, opts.cta.url) : '';
  return `<h1 style="margin:0 0 22px;font-family:${HEADING_FONT};font-size:26px;font-weight:700;color:#141A33;letter-spacing:-0.01em;line-height:1.25;">${esc(opts.heading)}</h1>
              <div style="font-size:16px;color:#2A2824;line-height:1.65;">
                ${opts.body}
              </div>
              ${panel}${button}${afterCta(opts)}`;
}

function footerContent(opts: EmailTemplateOptions, name: string, url: string): string {
  if (opts.footerHtml) return opts.footerHtml;
  const note = opts.footerText ?? `You received this from ${name}.`;
  return `<p style="margin:0 0 6px;font-size:12px;color:#8A857E;line-height:1.6;">${esc(note)}</p>
          <p style="margin:0;font-size:12px;color:#8A857E;line-height:1.6;"><a href="${esc(url)}" style="color:#8A857E;text-decoration:underline;">Open ${esc(name)}</a></p>`;
}

export function wrapEmail(opts: EmailTemplateOptions): string {
  const name = opts.appName ?? appName();
  const logo = opts.logoUrl ?? process.env['APP_LOGO_URL'] ?? '';
  const header = opts.hideHeader ? '' : `<tr><td style="padding:4px 8px 20px;">${brandMark(name, logo)}</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${esc(opts.heading)}</title>
  <style>@media only screen and (max-width:480px){.pad{padding:28px 22px 8px !important}h1{font-size:22px !important}}</style>
</head>
<body style="margin:0;padding:0;background:#F4F2EE;font-family:${FONT};-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;">
  ${preheaderHtml(opts.preheader)}
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F4F2EE;padding:32px 12px 40px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:600px;width:100%;">

        ${header}

        <tr><td style="background:#ffffff;border:1px solid #E8E5E0;border-top:4px solid #FF5A3C;border-radius:12px;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
            <tr><td class="pad" style="padding:36px 40px 12px;">
              ${cardContent(opts)}
            </td></tr>
          </table>
        </td></tr>

        <tr><td style="padding:22px 8px 0;">
          ${footerContent(opts, name, appUrl())}
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const URL_IN_TEXT_SPLIT = /(\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/;

/** Plain text as paragraphs: escaped, line breaks kept, web addresses turned into links. */
export function textToHtml(text: string, linkColor = '#C42E14'): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((para) => {
      const linked = para
        .split(URL_IN_TEXT_SPLIT)
        .map((piece, i) =>
          i % 2 === 1
            ? `<a href="${esc(piece)}" style="color:${linkColor};word-break:break-all;">${esc(piece)}</a>`
            : esc(piece),
        )
        .join('');
      return `<p style="margin:0 0 16px;">${linked.replace(/\n/g, '<br>')}</p>`;
    })
    .join('');
}

/**
 * Email that has no branded layout yet (a bare fragment, plain text, or nothing) gets the standard one, so every
 * message we send looks the same. A full HTML document is left as it is.
 */
export function withBrandedLayout(payload: {
  subject: string;
  html?: string | undefined;
  text?: string | undefined;
}): string | undefined {
  const html = payload.html?.trim();
  if (html && /^<!doctype html|^<html/i.test(html)) return payload.html;
  const body = html || (payload.text ? textToHtml(payload.text) : '');
  if (!body) return payload.html;
  return wrapEmail({ heading: payload.subject, body });
}
