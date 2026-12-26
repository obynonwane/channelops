import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import { webAppUrl } from '../lib/web-url.js';
import {
  getNewestOrgUserContactForStaff,
  markManagedBotRequestFulfilled,
  markManagedBotRequestRejected,
} from '../repositories/admin/managed-bots.js';
import { createManagedBotRequest, listPendingManagedBotRequests } from '../repositories/managed-bot-requests.js';
import { getOrg } from '../repositories/orgs.js';
import { getUserContact } from '../repositories/users.js';
import { appendAdminAudit } from '../repositories/admin/admin-accounts.js';
import {
  createPlatformConnection,
  deletePlatformConnection,
  mergePlatformConnectionMeta,
} from '../repositories/platform-connections.js';
import { logActivity } from './activity.js';
import { sendEmail } from './mailer.js';
import { saveOwnSlackApp } from './slack-own-app.js';
import { customBotMeta, newWebhookSecret, registerCustomBotWebhook } from './telegram-connector.js';

type Request = {
  id: string;
  orgId: string;
  platform: string;
  botDisplayName: string;
  botUsername: string;
  requestedBy?: string | null;
};
export type Outcome =
  { ok: true; connectionId: string; botUsername?: string } | { ok: false; status: 400 | 409 | 502; error: string };

export type SlackKeys = { clientId: string; clientSecret: string; signingSecret: string };

const appName = () => process.env['APP_NAME'] ?? 'ChannelOps';

async function whoToTell(db: Db, request: Request) {
  if (request.requestedBy) {
    const asker = await getUserContact(db, request.orgId, request.requestedBy).catch(() => null);
    if (asker?.email && !asker.deactivatedAt) return asker;
  }
  return getNewestOrgUserContactForStaff(db, request.orgId).catch(() => null);
}

async function tellCustomer(db: Db, request: Request, subject: string, lines: string[]) {
  const user = await whoToTell(db, request);
  if (!user?.email) return;
  sendEmail({
    to: user.email,
    subject,
    text: [`Hi ${user.name ?? ''},`, '', ...lines, '', `— The ${appName()} team`].join('\n'),
    html: '',
    fromName: appName(),
  }).catch((err: unknown) => {
    console.error(
      `[managed-bot-requests] could not email the customer about request ${request.id}:`,
      err instanceof Error ? err.name : 'error',
    );
  });
}

const noteLine = (adminNotes: string) => (adminNotes ? [`Note from our team: ${adminNotes}`, ''] : []);

const ALREADY_DONE: Outcome = { ok: false, status: 409, error: 'This request was already dealt with.' };

async function telegramUsername(botToken: string): Promise<string | null | 'unreachable'> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = (await res.json()) as Record<string, unknown>;
    if (!data['ok']) return null;
    return String((data['result'] as Record<string, unknown>)['username'] ?? '');
  } catch {
    return 'unreachable';
  }
}

export async function fulfilTelegramRequest(
  db: Db,
  request: Request,
  botToken: string,
  adminNotes: string,
): Promise<Outcome> {
  const username = await telegramUsername(botToken);
  if (username === 'unreachable') return { ok: false, status: 502, error: 'Could not reach Telegram. Try again.' };
  if (username === null) return { ok: false, status: 400, error: 'Invalid bot token — Telegram rejected it' };
  const secret = newWebhookSecret();
  const conn = await createPlatformConnection(db, {
    orgId: request.orgId,
    platform: 'telegram',
    name: `@${username}`,
    status: 'active',
    meta: customBotMeta(username, botToken, secret, {
      botDisplayName: request.botDisplayName,
      managedByChannelOps: true,
    }),
  });
  try {
    await registerCustomBotWebhook(botToken, conn.id, secret);
  } catch (err) {
    await deletePlatformConnection(db, conn.id, request.orgId);
    return { ok: false, status: 502, error: (err as Error).message };
  }
  const claimed = await markManagedBotRequestFulfilled(db, request.id, {
    encryptedToken: encryptSecret(botToken),
    channelId: null,
    adminNotes,
  });
  if (!claimed) {
    await deletePlatformConnection(db, conn.id, request.orgId);
    return ALREADY_DONE;
  }
  await tellCustomer(db, request, `Your Telegram bot @${username} is ready`, [
    'Your custom Telegram bot is set up and ready to use.',
    '',
    `Bot name:     ${request.botDisplayName}`,
    `Bot username: @${username}`,
    '',
    ...noteLine(adminNotes),
    `Next step: open ${webAppUrl('https://app.channelops.io')}/settings/integrations, click "Add a Telegram group", and add`,
    `@${username} to each group with the link we give you. Make it an admin so it can post.`,
  ]);
  return { ok: true, connectionId: conn.id, botUsername: username };
}

export async function fulfilSlackRequest(
  db: Db,
  request: Request,
  keys: SlackKeys,
  adminNotes: string,
): Promise<Outcome> {
  const saved = await saveOwnSlackApp(db, request.orgId, { name: request.botDisplayName, ...keys }, { reuse: false });
  await mergePlatformConnectionMeta(db, saved.connectionId, request.orgId, { managedByChannelOps: true });
  const claimed = await markManagedBotRequestFulfilled(db, request.id, {
    encryptedToken: null,
    channelId: null,
    adminNotes,
  });
  if (!claimed) {
    await deletePlatformConnection(db, saved.connectionId, request.orgId);
    return ALREADY_DONE;
  }
  await tellCustomer(db, request, `Your Slack app ${request.botDisplayName} is ready to install`, [
    'We made your Slack app. One step is left: install it in your workspace.',
    '',
    `Open ${webAppUrl('https://app.channelops.io')}/settings/integrations, find "${request.botDisplayName}" under "Your Slack apps",`,
    'and choose "Install in Slack". You need to be a Slack workspace admin.',
    '',
    ...noteLine(adminNotes),
  ]);
  return { ok: true, connectionId: saved.connectionId };
}

export async function rejectRequest(db: Db, request: Request, adminNotes: string, actor: StaffActor): Promise<boolean> {
  if (!(await markManagedBotRequestRejected(db, request.id, adminNotes))) return false;
  const what = request.platform === 'slack' ? 'Slack app' : 'bot';
  await tellCustomer(db, request, `Update on your ${what} request`, [
    `We weren't able to set up your requested ${what} (${request.botUsername ? `@${request.botUsername}` : request.botDisplayName}) at this time.`,
    '',
    `Reason: ${adminNotes}`,
    '',
    'Please contact support if you have questions.',
  ]);
  await audit(db, actor, request, 'managed_request.reject', {});
  await showInCustomerLog(db, request, 'managed_request.rejected', { reason: adminNotes });
  return true;
}

async function showInCustomerLog(db: Db, request: Request, action: string, extra: Record<string, unknown>) {
  await logActivity(db, {
    orgId: request.orgId,
    actorId: null,
    action,
    targetType: 'managed_bot_request',
    targetId: request.id,
    metadata: { platform: request.platform, name: request.botDisplayName, ...extra },
  });
}

export type StaffActor = { email: string | undefined; role: 'admin' | 'superadmin' };

async function audit(db: Db, actor: StaffActor, request: Request, action: string, after: Record<string, unknown>) {
  try {
    await appendAdminAudit(db, {
      actorRole: actor.role,
      action,
      ...(actor.email && { actorEmail: actor.email }),
      targetType: 'managed_bot_request',
      targetId: request.id,
      targetName: request.botDisplayName,
      afterState: { orgId: request.orgId, platform: request.platform, ...after },
    });
  } catch (err) {
    console.error('[managed bot request] could not write the audit entry:', err instanceof Error ? err.message : err);
  }
}

export type FulfilInput =
  | { platform: 'telegram'; botToken: string; adminNotes: string }
  | ({ platform: 'slack'; adminNotes: string } & SlackKeys);

export async function fulfilRequest(db: Db, request: Request, input: FulfilInput, actor: StaffActor): Promise<Outcome> {
  const outcome =
    input.platform === 'telegram'
      ? await fulfilTelegramRequest(db, request, input.botToken, input.adminNotes)
      : await fulfilSlackRequest(
          db,
          request,
          { clientId: input.clientId, clientSecret: input.clientSecret, signingSecret: input.signingSecret },
          input.adminNotes,
        );
  if (outcome.ok) {
    await audit(db, actor, request, 'managed_request.fulfil', { connectionId: outcome.connectionId });
    await showInCustomerLog(db, request, 'managed_request.fulfilled', {});
  }
  return outcome;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type NewRequest = {
  orgId: string;
  userId: string;
  platform: 'telegram' | 'slack';
  name: string;
  username: string;
  notes: string;
};

async function tellStaff(db: Db, r: NewRequest) {
  const adminEmail = process.env['ADMIN_NOTIFY_EMAIL'];
  if (!adminEmail) return;
  const [user, org] = await Promise.all([getUserContact(db, r.orgId, r.userId), getOrg(db, r.orgId)]);
  sendEmail({
    to: adminEmail,
    subject: `New ${r.platform === 'slack' ? 'Slack app' : 'Telegram bot'} request — ${org?.name ?? r.orgId}`,
    text: [
      `Org: ${org?.name ?? r.orgId} (${r.orgId})`,
      `Requested by: ${user?.name ?? ''} <${user?.email ?? ''}>`,
      `Name: ${r.name}`,
      r.username ? `Username: @${r.username}` : '',
      r.notes ? `Notes: ${r.notes}` : '',
      '',
      'Fulfil in the admin app → Bot and app requests',
    ]
      .filter(Boolean)
      .join('\n'),
    html: '',
  }).catch(() => {});
}

/** Several requests can be open; the same name on the same platform cannot be asked for twice. */
export async function createRequest(db: Db, r: NewRequest): Promise<'duplicate' | { id: string }> {
  const open = await listPendingManagedBotRequests(db, r.orgId);
  if (open.some((o) => o.platform === r.platform && sameName(o.botDisplayName, r.name))) return 'duplicate';
  const created = await createManagedBotRequest(db, {
    orgId: r.orgId,
    platform: r.platform,
    botDisplayName: r.name,
    botUsername: r.username,
    notes: r.notes,
    requestedBy: r.userId,
  });
  await tellStaff(db, r);
  return { id: created!.id };
}
