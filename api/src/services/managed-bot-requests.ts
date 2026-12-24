import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import { webAppUrl } from '../lib/web-url.js';
import {
  getNewestOrgUserContactForStaff,
  markManagedBotRequestFulfilled,
  markManagedBotRequestRejected,
} from '../repositories/admin/managed-bots.js';
import { createPlatformConnection, deletePlatformConnection } from '../repositories/platform-connections.js';
import { sendEmail } from './mailer.js';
import { saveOwnSlackApp } from './slack-own-app.js';
import { customBotMeta, newWebhookSecret, registerCustomBotWebhook } from './telegram-connector.js';

type Request = { id: string; orgId: string; platform: string; botDisplayName: string; botUsername: string };
export type Outcome =
  { ok: true; connectionId: string; botUsername?: string } | { ok: false; status: 400 | 502; error: string };

export type SlackKeys = { clientId: string; clientSecret: string; signingSecret: string };

const appName = () => process.env['APP_NAME'] ?? 'ChannelOps';

async function tellCustomer(db: Db, orgId: string, subject: string, lines: string[]) {
  const user = await getNewestOrgUserContactForStaff(db, orgId);
  if (!user?.email) return;
  sendEmail({
    to: user.email,
    subject,
    text: [`Hi ${user.name ?? ''},`, '', ...lines, '', `— The ${appName()} team`].join('\n'),
    html: '',
    fromName: appName(),
  }).catch(() => {});
}

const noteLine = (adminNotes: string) => (adminNotes ? [`Note from our team: ${adminNotes}`, ''] : []);

async function telegramUsername(botToken: string): Promise<string | null> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
  const data = (await res.json()) as Record<string, unknown>;
  if (!data['ok']) return null;
  return String((data['result'] as Record<string, unknown>)['username'] ?? '');
}

export async function fulfilTelegramRequest(
  db: Db,
  request: Request,
  botToken: string,
  adminNotes: string,
): Promise<Outcome> {
  const username = await telegramUsername(botToken);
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
  await markManagedBotRequestFulfilled(db, request.id, {
    encryptedToken: encryptSecret(botToken),
    channelId: null,
    adminNotes,
  });
  await tellCustomer(db, request.orgId, `Your Telegram bot @${username} is ready`, [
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
  const saved = await saveOwnSlackApp(db, request.orgId, { name: request.botDisplayName, ...keys });
  await markManagedBotRequestFulfilled(db, request.id, { encryptedToken: null, channelId: null, adminNotes });
  await tellCustomer(db, request.orgId, `Your Slack app ${request.botDisplayName} is ready to install`, [
    'We made your Slack app. One step is left: install it in your workspace.',
    '',
    `Open ${webAppUrl('https://app.channelops.io')}/settings/integrations, find "${request.botDisplayName}" under "Your Slack apps",`,
    'and choose "Install in Slack". You need to be a Slack workspace admin.',
    '',
    ...noteLine(adminNotes),
  ]);
  return { ok: true, connectionId: saved.connectionId };
}

export async function rejectRequest(db: Db, request: Request, adminNotes: string): Promise<void> {
  await markManagedBotRequestRejected(db, request.id, adminNotes);
  const what = request.platform === 'slack' ? 'Slack app' : 'bot';
  await tellCustomer(db, request.orgId, `Update on your ${what} request`, [
    `We weren't able to set up your requested ${what} (${request.botUsername ? `@${request.botUsername}` : request.botDisplayName}) at this time.`,
    '',
    `Reason: ${adminNotes}`,
    '',
    'Please contact support if you have questions.',
  ]);
}

export type FulfilInput =
  | { platform: 'telegram'; botToken: string; adminNotes: string }
  | ({ platform: 'slack'; adminNotes: string } & SlackKeys);

export function fulfilRequest(db: Db, request: Request, input: FulfilInput): Promise<Outcome> {
  if (input.platform === 'telegram') return fulfilTelegramRequest(db, request, input.botToken, input.adminNotes);
  const keys = { clientId: input.clientId, clientSecret: input.clientSecret, signingSecret: input.signingSecret };
  return fulfilSlackRequest(db, request, keys, input.adminNotes);
}
