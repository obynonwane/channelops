/**
 * Who may connect and disconnect a platform: the Org Owner and Org Admins only (SAAS_PRD.md section 16.3, "Connect new
 * platform (org-level)"). Space roles, and members with no role, are refused with a plain message.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const ctx = { orgRole: null as string | null };
const disconnectConnection = vi.fn();
const getPlatformConnection = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string | null) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', ctx.orgRole);
    await next();
  },
}));
vi.mock('../services/connection-disconnect.js', () => ({ disconnectConnection }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformConnection,
}));

const routes = {
  'google-chat': (await import('../routes/connectors/google-chat.js')).googleChatRoute,
  line: (await import('../routes/connectors/line.js')).lineRoute,
  mattermost: (await import('../routes/connectors/mattermost.js')).mattermostRoute,
  rocketchat: (await import('../routes/connectors/rocketchat.js')).rocketchatRoute,
  teams: (await import('../routes/connectors/teams.js')).teamsRoute,
  viber: (await import('../routes/connectors/viber.js')).viberRoute,
  'telegram/bring': (await import('../routes/connectors/telegram-bring.js')).telegramBringRoute,
  telegram: (await import('../routes/connectors/telegram.js')).telegramRoute,
  sms: (await import('../routes/connectors/sms.js')).smsRoute,
  whatsapp: (await import('../routes/connectors/whatsapp.js')).whatsappRoute,
  email: (await import('../routes/connectors/email.js')).emailRoute,
  slack: (await import('../routes/connectors/slack.js')).slackRoute,
  discord: (await import('../routes/connectors/discord.js')).discordRoute,
};
const app = new Hono();
for (const [path, route] of Object.entries(routes)) app.route(`/api/connectors/${path}`, route);

const call = (method: string, path: string) =>
  app.request(`/api/connectors/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(method === 'POST' && { body: '{}' }),
  });

const guarded: [string, string][] = [
  ['DELETE', 'google-chat/connections/c-1'],
  ['DELETE', 'line/connections/c-1'],
  ['DELETE', 'mattermost/connections/c-1'],
  ['DELETE', 'rocketchat/connections/c-1'],
  ['DELETE', 'teams/connections/c-1'],
  ['DELETE', 'viber/connections/c-1'],
  ['DELETE', 'telegram/connections/c-1'],
  ['DELETE', 'slack/connections/c-1'],
  ['DELETE', 'discord/connections/c-1'],
  ['DELETE', 'whatsapp/connections/c-1'],
  ['DELETE', 'sms/connections/c-1'],
  ['DELETE', 'email/connections/c-1'],
  ['GET', 'slack/install'],
  ['GET', 'slack/connections/c-1/reauth'],
  ['GET', 'slack/apps/c-1/setup'],
  ['POST', 'slack/install-request'],
  ['POST', 'discord/webhook-connect'],
  ['GET', 'discord/install'],
  ['POST', 'google-chat/connect'],
  ['POST', 'google-chat/oauth/connect'],
  ['POST', 'line/connect'],
  ['POST', 'mattermost/connect'],
  ['POST', 'rocketchat/connect'],
  ['POST', 'teams/connect'],
  ['POST', 'teams/oauth/connect'],
  ['POST', 'viber/connect'],
  ['POST', 'sms/connect'],
  ['POST', 'whatsapp/connect'],
  ['POST', 'email/connect'],
  ['POST', 'telegram/connect-custom-bot'],
  ['POST', 'telegram/bring/inspect'],
  ['POST', 'telegram/bring/check'],
  ['POST', 'telegram/bring/chat-name'],
  ['POST', 'telegram/bring/commit'],
];

const refused = [
  { who: 'a member with no role', role: null },
  { who: 'a Space Admin', role: 'space_admin' },
];
const allowed = [
  { who: 'an Org Admin', role: 'org_admin' },
  { who: 'the Org Owner', role: 'org_owner' },
];

beforeEach(() => {
  vi.resetAllMocks();
  disconnectConnection.mockResolvedValue('deleted');
  getPlatformConnection.mockResolvedValue(undefined);
});

describe.each(guarded)('%s /api/connectors/%s', (method, path) => {
  it.each(refused)('refuses $who, with a plain message, and changes nothing', async ({ role }) => {
    ctx.orgRole = role;
    const res = await call(method, path);
    expect(res.status).toBe(403);
    const { error } = (await res.json()) as { error: string };
    expect(error).toMatch(/Org Owner/);
    expect(error).toMatch(/Org Admin/);
    expect(disconnectConnection).not.toHaveBeenCalled();
  });

  it.each(allowed)('lets $who through to the route', async ({ role }) => {
    ctx.orgRole = role;
    expect((await call(method, path)).status).not.toBe(403);
  });
});
