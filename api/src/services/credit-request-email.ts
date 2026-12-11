import { getAppName, getLogoUrl } from '../db/lib/system-settings.js';
import type { Db } from '../db/index.js';
import { webAppUrl } from '../lib/web-url.js';
import { listAdminRecipients } from '../repositories/org-admins.js';
import { wrapEmail } from './email-templates.js';
import { sendEmail } from './mailer.js';

export const CREDIT_REQUEST_EVENT = 'credit_request';

type Asked = { orgId: string; requesterName: string; type: string; amount: number; note: string | null };

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Emails every Org Owner and Org Admin that someone asked for credits. An admin who saved notification preferences
 * without this event is left out; one who never saved any still gets it. A failed email never fails the request.
 */
export async function emailAdminsOfRequest(db: Db, asked: Asked): Promise<void> {
  const admins = (await listAdminRecipients(db, asked.orgId)).filter(
    (a) => a.emailOn === null || a.emailOn.includes(CREDIT_REQUEST_EVENT),
  );
  if (admins.length === 0) return;
  const [appName, logoUrl] = await Promise.all([getAppName(), getLogoUrl()]);
  const what = `${asked.amount} ${asked.type} credits`;
  const text = [`${asked.requesterName} asked for ${what}.`, asked.note ? `Note: ${asked.note}` : null]
    .filter(Boolean)
    .join('\n\n');
  const html = wrapEmail({
    appName,
    ...(logoUrl && { logoUrl }),
    heading: `${asked.requesterName} asked for ${what}`,
    body: asked.note ? `<p style="margin:0 0 16px;">Note: ${escape(asked.note)}</p>` : '',
    cta: { label: 'Review the request', url: webAppUrl('http://localhost:3000') },
    footerText: 'You received this because you are an administrator. You can switch it off on the notifications page.',
  });
  await Promise.allSettled(
    admins.map((admin) =>
      sendEmail({ to: admin.email, subject: `${asked.requesterName} asked for credits`, html, text }).catch((err) => {
        console.error('[credit-request] could not email an admin:', err);
      }),
    ),
  );
}
