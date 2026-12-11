import { getAppName, getLogoUrl } from '../db/lib/system-settings.js';
import type { Db } from '../db/index.js';
import { webAppUrl } from '../lib/web-url.js';
import { listAdminRecipients } from '../repositories/org-admins.js';
import { wrapEmail } from './email-templates.js';
import { sendEmail } from './mailer.js';

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type Notice = { subject: string; heading: string; lines: string[]; buttonLabel: string };

/**
 * Mandatory: goes to the Org Owner and every Org Admin whatever their notification preferences, because it is about
 * money and about sending stopping. A failed email is logged and never stops the billing run.
 */
async function emailOwnerAndAdmins(db: Db, orgId: string, notice: Notice): Promise<void> {
  const admins = await listAdminRecipients(db, orgId);
  if (admins.length === 0) return;
  const [appName, logoUrl] = await Promise.all([getAppName(), getLogoUrl()]);
  const html = wrapEmail({
    appName,
    ...(logoUrl && { logoUrl }),
    heading: notice.heading,
    body: notice.lines.map((l) => `<p style="margin:0 0 16px;">${escape(l)}</p>`).join(''),
    cta: { label: notice.buttonLabel, url: `${webAppUrl()}/settings/billing` },
    footerText: 'You received this because you are an owner or administrator. It cannot be switched off.',
  });
  const text = notice.lines.join('\n\n');
  await Promise.allSettled(
    admins.map((admin) =>
      sendEmail({ to: admin.email, subject: notice.subject, html, text }).catch((err) => {
        console.error('[billing] could not email an admin:', err);
      }),
    ),
  );
}

const formatDay = (d: Date): string => d.toISOString().slice(0, 10);

export function emailPaymentFailed(
  db: Db,
  orgId: string,
  info: { reason: string; nextTry: Date | null; readOnlyOn: Date; providerOff?: boolean },
): Promise<void> {
  const next = info.nextTry
    ? `We will try again on ${formatDay(info.nextTry)}.`
    : 'We will not try again automatically.';
  if (info.providerOff) return emailProviderOff(db, orgId, info.readOnlyOn);
  return emailOwnerAndAdmins(db, orgId, {
    subject: 'Your payment did not go through',
    heading: 'Your payment did not go through',
    lines: [
      `We could not take your subscription payment (${info.reason}).`,
      `${next} If it is still unpaid on ${formatDay(info.readOnlyOn)}, sending will be paused. Everything else keeps working.`,
      'Update your payment method to fix it.',
    ],
    buttonLabel: 'Update payment method',
  });
}

function emailProviderOff(db: Db, orgId: string, readOnlyOn: Date): Promise<void> {
  return emailOwnerAndAdmins(db, orgId, {
    subject: 'Start a new payment to keep your plan',
    heading: 'Start a new payment to keep your plan',
    lines: [
      'We can no longer take your subscription payment with the payment company you signed up with, so your card cannot be charged again there.',
      `Start a new payment to keep your plan. If it is still unpaid on ${formatDay(readOnlyOn)}, sending will be paused. Everything else keeps working.`,
    ],
    buttonLabel: 'Start a new payment',
  });
}

export function emailSendingPaused(db: Db, orgId: string): Promise<void> {
  return emailOwnerAndAdmins(db, orgId, {
    subject: 'Sending is paused because a payment is overdue',
    heading: 'Sending is paused',
    lines: [
      'Your subscription payment is still overdue, so sending is paused on every channel.',
      'Your team can still sign in, browse, export and read logs. Scheduled messages are held and go out within an hour after you pay.',
    ],
    buttonLabel: 'Update payment method',
  });
}

export function emailSubscriptionEnded(db: Db, orgId: string): Promise<void> {
  return emailOwnerAndAdmins(db, orgId, {
    subject: 'Your subscription has ended',
    heading: 'Your subscription has ended',
    lines: [
      'The paid period you cancelled has ended, so sending is paused on every channel.',
      'Your team can still sign in, browse, export and read logs. Start a new subscription to send again; your credits are kept.',
    ],
    buttonLabel: 'Start a subscription',
  });
}
