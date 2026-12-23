/**
 * The connection lists go to every member of the organisation, including a Viewer. They must not carry a stored
 * credential, not even its encrypted form, but still say what the connection is (name, status, workspace name).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getPlatformConnectionsByOrg = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string | null) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', 'org_viewer');
    await next();
  },
}));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformConnectionsByOrg,
}));

vi.mock('../repositories/connection-channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listConnectionChannelsPage: async () => ({ rows: [], total: 0 }),
  countChannelsByConnection: async () => new Map(),
}));

const SECRET = 'CIPHERTEXT-OF-A-SECRET';
const row = {
  id: 'conn-1',
  orgId: 'org-1',
  name: 'Acme workspace',
  status: 'active',
  meta: {
    teamName: 'Acme',
    guildName: 'Acme server',
    spaceName: 'Ops',
    token: SECRET,
    webhookUrl: SECRET,
    webhookSecret: SECRET,
    accountSid: SECRET,
    oauth: { accessToken: SECRET },
  },
};

const routes = {
  slack: (await import('../routes/connectors/slack.js')).slackRoute,
  discord: (await import('../routes/connectors/discord.js')).discordRoute,
  whatsapp: (await import('../routes/connectors/whatsapp.js')).whatsappRoute,
  sms: (await import('../routes/connectors/sms.js')).smsRoute,
  email: (await import('../routes/connectors/email.js')).emailRoute,
  'google-chat': (await import('../routes/connectors/google-chat.js')).googleChatRoute,
  line: (await import('../routes/connectors/line.js')).lineRoute,
  mattermost: (await import('../routes/connectors/mattermost.js')).mattermostRoute,
  rocketchat: (await import('../routes/connectors/rocketchat.js')).rocketchatRoute,
  teams: (await import('../routes/connectors/teams.js')).teamsRoute,
  viber: (await import('../routes/connectors/viber.js')).viberRoute,
};
const app = new Hono();
for (const [path, route] of Object.entries(routes)) app.route(`/api/connectors/${path}`, route);

beforeEach(() => {
  vi.resetAllMocks();
  getPlatformConnectionsByOrg.mockResolvedValue([row]);
});

describe.each(Object.keys(routes))('GET /api/connectors/%s/connections', (path) => {
  it('lists the connection without any stored credential', async () => {
    const res = await app.request(`/api/connectors/${path}/connections`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(SECRET);
    const { connections } = JSON.parse(text) as { connections: { id: string; name: string; status: string }[] };
    const [first] = connections as unknown as { meta: Record<string, unknown> }[];
    expect(connections[0]).toMatchObject({ id: 'conn-1', name: 'Acme workspace', status: 'active' });
    expect(first!.meta).toMatchObject({ teamName: 'Acme', guildName: 'Acme server', spaceName: 'Ops' });
  });
});
