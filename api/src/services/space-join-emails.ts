import { sendEmail } from './mailer.js';
import { joinDecisionEmail, joinRequestEmail } from './email-templates.js';
import { getAppName, getLogoUrl } from '../db/lib/system-settings.js';
import { webAppUrl } from '../lib/web-url.js';

async function branding() {
  const [appName, logo] = await Promise.all([getAppName(), getLogoUrl()]);
  return { appName, ...(logo && { logoUrl: logo }) };
}

export async function sendJoinRequestEmail(opts: {
  to: string;
  requesterName: string;
  spaceName: string;
  spaceId: string;
}): Promise<void> {
  const brand = await branding();
  const reviewUrl = `${webAppUrl('http://localhost:3000')}/spaces/${opts.spaceId}/settings`;
  await sendEmail({
    to: opts.to,
    subject: `${opts.requesterName} would like to join ${opts.spaceName}`,
    html: joinRequestEmail({ requesterName: opts.requesterName, spaceName: opts.spaceName, reviewUrl, ...brand }),
    text: `${opts.requesterName} asked to join ${opts.spaceName}.\n\nReview the request: ${reviewUrl}`,
  });
}

export async function sendJoinDecisionEmail(opts: { to: string; spaceName: string; approved: boolean }): Promise<void> {
  const brand = await branding();
  const base = webAppUrl('http://localhost:3000');
  const spaceUrl = opts.approved ? `${base}/dashboard` : `${base}/choose-space`;
  await sendEmail({
    to: opts.to,
    subject: opts.approved ? `You are in ${opts.spaceName}` : `Your request to join ${opts.spaceName} was declined`,
    html: joinDecisionEmail({ spaceName: opts.spaceName, approved: opts.approved, spaceUrl, ...brand }),
    text: opts.approved
      ? `An admin let you into ${opts.spaceName}: ${spaceUrl}`
      : `An admin of ${opts.spaceName} declined your request. See other Spaces: ${spaceUrl}`,
  });
}
