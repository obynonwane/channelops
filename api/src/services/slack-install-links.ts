import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/index.js';
import { apiPublicUrl } from '../lib/public-url.js';
import {
  attachConnectionToLink,
  cancelSlackInstallLink,
  claimSlackInstallLink,
  countWaitingSlackInstallLinks,
  createSlackInstallLink,
  findLiveSlackInstallLink,
  releaseSlackInstallLink,
} from '../repositories/slack-install-links.js';
import { getPlatformConnection, mergePlatformConnectionMeta } from '../repositories/platform-connections.js';
import { exchangeSlackCode } from './slack-connector.js';
import { emailConfigured, sendEmail } from './mailer.js';
import { slackInstallRequestEmail } from './email-templates.js';
import { getUserContact } from '../repositories/users.js';
import { setConnectionHomeSpace } from './channel-home.js';
import { logActivity } from './activity.js';

export const MAX_WAITING_LINKS = 5;
const LINK_DAYS = 7;
const STATE_PREFIX = 'link.';

export const hashLinkSecret = (secret: string) => createHash('sha256').update(secret).digest('hex');

export const linkStateFor = (secret: string) => `${STATE_PREFIX}${secret}`;

/** The secret inside a Slack `state` that came from an install link; undefined for any other state. */
export function linkSecretFromState(state: string): string | undefined {
  return state.startsWith(STATE_PREFIX) ? state.slice(STATE_PREFIX.length) : undefined;
}

export const linkUrlFor = (secret: string) =>
  `${apiPublicUrl().replace(/\/+$/, '')}/api/connectors/slack/install-link/${secret}`;

export const TOO_MANY_LINKS = `You already have ${MAX_WAITING_LINKS} links waiting. Cancel one to make a new one.`;

export async function createInstallLink(
  db: Db,
  caller: { orgId: string; userId: string },
  spaceId: string | null,
): Promise<{ ok: true; id: string; url: string; expiresAt: Date } | { ok: false; error: string }> {
  if ((await countWaitingSlackInstallLinks(db, caller.orgId)) >= MAX_WAITING_LINKS) {
    return { ok: false, error: TOO_MANY_LINKS };
  }
  const secret = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + LINK_DAYS * 24 * 3600_000);
  const link = await createSlackInstallLink(db, {
    orgId: caller.orgId,
    spaceId,
    createdBy: caller.userId,
    tokenHash: hashLinkSecret(secret),
    expiresAt,
  });
  await logActivity(db, {
    orgId: caller.orgId,
    actorId: caller.userId,
    action: 'slack_install_link.created',
    spaceId,
    targetType: 'slack_install_link',
    targetId: link.id,
  });
  return { ok: true, id: link.id, url: linkUrlFor(secret), expiresAt };
}

export async function cancelInstallLink(db: Db, caller: { orgId: string; userId: string }, id: string) {
  const done = await cancelSlackInstallLink(db, caller.orgId, id);
  if (done) {
    await logActivity(db, {
      orgId: caller.orgId,
      actorId: caller.userId,
      action: 'slack_install_link.cancelled',
      targetType: 'slack_install_link',
      targetId: id,
    });
  }
  return done;
}

export async function isInstallLinkLive(db: Db, secret: string): Promise<boolean> {
  return (await findLiveSlackInstallLink(db, hashLinkSecret(secret))) !== undefined;
}

export type LinkConnect = { ok: true; connectionId: string; workspaceName: string } | { ok: false };

/** Finishes an install that came from a link: no sign-in, the link names the organisation. */
export async function connectViaLink(db: Db, code: string, secret: string): Promise<LinkConnect> {
  const link = await claimSlackInstallLink(db, hashLinkSecret(secret));
  if (!link) return { ok: false };
  let connectionId: string;
  try {
    ({ connectionId } = await exchangeSlackCode(db, code, link.orgId));
  } catch {
    await releaseSlackInstallLink(db, link.id);
    return { ok: false };
  }
  await recordLinkConnection(db, link, connectionId);
  const connection = await getPlatformConnection(db, connectionId, link.orgId);
  return { ok: true, connectionId, workspaceName: connection?.name ?? '' };
}

/** The workspace is already connected; a failure here must not turn it into a failed install. */
async function recordLinkConnection(
  db: Db,
  link: { id: string; orgId: string; spaceId: string | null; createdBy: string },
  connectionId: string,
): Promise<void> {
  try {
    await attachConnectionToLink(db, link.id, connectionId);
    await mergePlatformConnectionMeta(db, connectionId, link.orgId, { connectedViaLink: true });
    if (link.spaceId) await setConnectionHomeSpace(db, link.orgId, connectionId, link.spaceId);
    await logActivity(db, {
      orgId: link.orgId,
      actorId: link.createdBy,
      action: 'slack_install_link.used',
      spaceId: link.spaceId,
      targetType: 'platform_connection',
      targetId: connectionId,
    });
  } catch (err) {
    console.error('[Slack install link] could not record the connection:', err);
  }
}

export type EmailRequest = { ok: true } | { ok: false; status: 409 | 502 | 503; error: string };

export const EMAIL_NOT_SET_UP =
  'We could not send the email because email is not set up. Copy the link and send it yourself.';
export const EMAIL_NOT_SENT = 'We could not send the email. Copy the link and send it yourself.';

/** Makes a link and emails it to the admin. A link that could not be sent is cancelled, so it does not use up one of the five. */
export async function requestInstallByEmail(
  db: Db,
  caller: { orgId: string; userId: string },
  request: { adminEmail: string; workspaceName?: string | undefined; spaceId: string | null },
): Promise<EmailRequest> {
  if (!emailConfigured()) return { ok: false, status: 503, error: EMAIL_NOT_SET_UP };
  const made = await createInstallLink(db, caller, request.spaceId);
  if (!made.ok) return { ok: false, status: 409, error: made.error };
  const user = await getUserContact(db, caller.orgId, caller.userId);
  const senderName = (user as { name?: string } | undefined)?.name ?? user?.email ?? 'A team member';
  try {
    await sendEmail({
      to: request.adminEmail,
      subject: `${senderName} wants to connect ChannelOps to ${request.workspaceName ?? 'your Slack workspace'}`,
      html: slackInstallRequestEmail({ senderName, workspaceName: request.workspaceName, installUrl: made.url }),
    });
  } catch {
    await cancelInstallLink(db, caller, made.id);
    return { ok: false, status: 502, error: EMAIL_NOT_SENT };
  }
  return { ok: true };
}
