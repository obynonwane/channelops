import { safeFetch } from '../lib/safe-fetch.js';
import { sendEmail } from '../services/mailer.js';
import { getOrgCredential } from '../lib/get-org-credentials.js';
import { webAppUrl } from '../lib/web-app-url.js';

function htmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildHtml(opts: {
  subject: string;
  text: string;
  orgDisplayName: string;
  logoUrl: string | null;
  unsubUrl: string;
  showLogo?: boolean;
  showHeader?: boolean;
  customFooter?: string | null;
}): string {
  const { subject, text, orgDisplayName, logoUrl, unsubUrl, showLogo = true, showHeader = true, customFooter } = opts;
  const effectiveLogo = showLogo ? logoUrl : null;
  const headerContent = effectiveLogo
    ? `<img class="logo" src="${htmlEscape(effectiveLogo)}" alt="${htmlEscape(orgDisplayName)}">`
    : `<span class="org-name">${htmlEscape(orgDisplayName)}</span>`;

  const customFooterHtml = customFooter
    ? `<p style="margin-top:12px;padding-top:12px;border-top:1px solid #E5E3DF">${htmlEscape(customFooter)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0F0E0C;background:#fff}
  .header{border-bottom:1px solid #E5E3DF;padding-bottom:16px;margin-bottom:24px}
  .logo{height:32px;display:block}
  .org-name{font-weight:600;font-size:16px}
  .title{font-size:22px;font-weight:700;margin-bottom:16px;line-height:1.3}
  .body{line-height:1.7;white-space:pre-wrap;font-size:15px}
  .footer{border-top:1px solid #E5E3DF;margin-top:32px;padding-top:16px;font-size:12px;color:#888}
  a{color:#C84000}
</style>
</head>
<body>
  ${showHeader ? `<div class="header">${headerContent}</div>` : ''}
  <div class="title">${htmlEscape(subject)}</div>
  <div class="body">${htmlEscape(text)}</div>
  <div class="footer">
    ${customFooterHtml}
    <p>You received this message from ${htmlEscape(orgDisplayName)}.</p>
    <p><a href="${htmlEscape(unsubUrl)}">Unsubscribe</a> from these messages.</p>
  </div>
</body>
</html>`;
}

export async function sendEmailMessage(
  fromEmail: string,
  fromName: string,
  toEmail: string,
  payload: { title: string; text: string; subject?: string; attachmentUrls?: string[] },
  ctx: {
    orgFromName: string | null | undefined;
    orgId: string;
    branding: { displayName: string | null; logoUrl: string | null };
    ackToken?: string | null;
    brandedReach?: { showLogoInEmail: boolean; showBrandInEmail: boolean; customEmailFooter: string | null } | null;
  },
): Promise<{ messageId: string }> {
  const { orgFromName, orgId, branding, ackToken, brandedReach } = ctx;
  const effectiveFromName = orgFromName || fromName;
  const subject = payload.subject || payload.title || '(no subject)';
  const orgDisplayName = branding.displayName || orgFromName || fromName || process.env['APP_NAME'] || 'ChannelOps';

  const unsubToken = Buffer.from(`${toEmail}:${orgId}`).toString('base64url');
  const appUrl = webAppUrl();
  const unsubUrl = `${appUrl}/unsubscribe/${unsubToken}`;

  const ackSection = ackToken
    ? `\n\nTo confirm you've received and actioned this message:\n${appUrl}/ack/${ackToken}\n\nNeed more time? ${appUrl}/ack/extend?token=${ackToken}`
    : '';

  const textWithFooter = `${payload.text}${ackSection}\n\n---\nTo unsubscribe, visit: ${unsubUrl}`;

  const html = buildHtml({
    subject,
    text: payload.text + ackSection,
    orgDisplayName,
    logoUrl: branding.logoUrl,
    unsubUrl,
    showLogo: brandedReach?.showLogoInEmail ?? true,
    showHeader: brandedReach?.showBrandInEmail ?? true,
    customFooter: brandedReach?.customEmailFooter ?? null,
  });

  const byokResendKey = await getOrgCredential(orgId, 'resend').catch(() => null);

  // Build Resend-compatible attachments array
  type ResendAttachment = { filename: string; content: string; content_type?: string };
  const attachments: ResendAttachment[] = [];
  if (payload.attachmentUrls && payload.attachmentUrls.length > 0) {
    for (const url of payload.attachmentUrls) {
      try {
        const fileRes = await safeFetch(url, { maxBytes: 25_000_000 });
        if (!fileRes.ok) continue;
        const buffer = Buffer.from(await fileRes.arrayBuffer());
        const filename = url.split('/').pop()?.split('?')[0] ?? 'attachment';
        const contentType = fileRes.headers.get('content-type') ?? 'application/octet-stream';
        attachments.push({ filename, content: buffer.toString('base64'), content_type: contentType });
      } catch {
        // Skip attachment that can't be fetched
      }
    }
  }

  const messageId = await sendEmail(
    {
      to: toEmail,
      subject,
      text: textWithFooter,
      html,
      from: fromEmail,
      ...(effectiveFromName && { fromName: effectiveFromName }),
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      ...(attachments.length > 0 && { attachments }),
    },
    byokResendKey ?? undefined,
  );

  return { messageId };
}
