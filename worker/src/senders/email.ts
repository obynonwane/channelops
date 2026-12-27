import { safeFetch } from '../lib/safe-fetch.js';
import { attachmentNote, fileNameOf, type SendResult } from '../lib/send-result.js';
import { sendEmail } from '../services/mailer.js';
import { getOrgCredential } from '../lib/get-org-credentials.js';
import { apiPublicUrl, webAppUrl } from '../lib/web-app-url.js';
import { textToHtml, wrapEmail } from '../services/email-templates.js';

function htmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildHtml(opts: {
  subject: string;
  text: string;
  orgDisplayName: string;
  logoUrl: string | null;
  unsubUrl: string;
  ack?: { confirmUrl: string; extendUrl: string } | null;
  showLogo?: boolean;
  showHeader?: boolean;
  customFooter?: string | null;
}): string {
  const {
    subject,
    text,
    orgDisplayName,
    logoUrl,
    unsubUrl,
    ack,
    showLogo = true,
    showHeader = true,
    customFooter,
  } = opts;
  const customFooterHtml = customFooter
    ? `<p style="margin:0 0 10px;font-size:12px;color:#6B6560;line-height:1.6;">${htmlEscape(customFooter)}</p>`
    : '';
  const footerHtml = `${customFooterHtml}<p style="margin:0 0 6px;font-size:12px;color:#8A857E;line-height:1.6;">You received this message from ${htmlEscape(orgDisplayName)}.</p>
<p style="margin:0;font-size:12px;color:#8A857E;line-height:1.6;"><a href="${htmlEscape(unsubUrl)}" style="color:#8A857E;text-decoration:underline;">Unsubscribe</a> from these messages.</p>`;

  return wrapEmail({
    appName: orgDisplayName,
    logoUrl: showLogo && logoUrl ? logoUrl : '',
    hideHeader: !showHeader,
    heading: subject,
    body: textToHtml(text),
    ...(ack && {
      cta: { label: "Confirm you've seen this", url: ack.confirmUrl },
      secondaryLink: { prefix: 'Need more time?', label: 'Request an extension', url: ack.extendUrl },
    }),
    footerHtml,
  });
}

type ResendAttachment = { filename: string; content: string; content_type?: string };

async function fetchAttachments(urls: string[]): Promise<{ attachments: ResendAttachment[]; failed: string[] }> {
  const attachments: ResendAttachment[] = [];
  const failed: string[] = [];
  for (const url of urls) {
    const filename = fileNameOf(url);
    try {
      const fileRes = await safeFetch(url, { maxBytes: 25_000_000 });
      if (!fileRes.ok) {
        failed.push(filename);
        continue;
      }
      const buffer = Buffer.from(await fileRes.arrayBuffer());
      const contentType = fileRes.headers.get('content-type') ?? 'application/octet-stream';
      attachments.push({ filename, content: buffer.toString('base64'), content_type: contentType });
    } catch (err) {
      console.warn(`[email] attachment ${filename} not fetched:`, err instanceof Error ? err.message : err);
      failed.push(filename);
    }
  }
  return { attachments, failed };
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
    provider?: string | undefined;
    replyTo?: string | null | undefined;
  },
): Promise<SendResult> {
  const { orgFromName, orgId, branding, ackToken, brandedReach, provider, replyTo } = ctx;
  const effectiveFromName = orgFromName || fromName;
  const subject = payload.subject || payload.title || '(no subject)';
  const orgDisplayName = branding.displayName || orgFromName || fromName || process.env['APP_NAME'] || 'ChannelOps';

  const unsubToken = Buffer.from(`${toEmail}:${orgId}`).toString('base64url');
  const appUrl = webAppUrl();
  const ackUrl = apiPublicUrl();
  const unsubUrl = `${appUrl}/unsubscribe/${unsubToken}`;

  const ackSection = ackToken
    ? `\n\nTo confirm you've received and actioned this message:\n${ackUrl}/ack/${ackToken}\n\nNeed more time? ${ackUrl}/ack/extend?token=${ackToken}`
    : '';

  const textWithFooter = `${payload.text}${ackSection}\n\n---\nTo unsubscribe, visit: ${unsubUrl}`;

  const html = buildHtml({
    subject,
    text: payload.text,
    ack: ackToken
      ? { confirmUrl: `${ackUrl}/ack/${ackToken}`, extendUrl: `${ackUrl}/ack/extend?token=${ackToken}` }
      : null,
    orgDisplayName,
    logoUrl: branding.logoUrl,
    unsubUrl,
    showLogo: brandedReach?.showLogoInEmail ?? true,
    showHeader: brandedReach?.showBrandInEmail ?? true,
    customFooter: brandedReach?.customEmailFooter ?? null,
  });

  const ownKey = await getOrgCredential(orgId, 'resend').catch(() => null);

  const { attachments, failed } = await fetchAttachments(payload.attachmentUrls ?? []);

  const messageId = await sendEmail(
    {
      to: toEmail,
      subject,
      text: textWithFooter,
      html,
      from: fromEmail,
      ...(effectiveFromName && { fromName: effectiveFromName }),
      ...(replyTo && { replyTo }),
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      ...(attachments.length > 0 && { attachments }),
    },
    { provider, apiKey: ownKey ?? undefined },
  );

  const note = attachmentNote(failed, payload.attachmentUrls?.length ?? 0);
  return { messageId, ...(note && { note }) };
}
