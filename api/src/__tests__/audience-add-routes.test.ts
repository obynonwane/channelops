/** Every route that adds a channel refuses a request with no audience, and a valid import links the audience. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

const REFUSAL = 'Pick an audience for this channel.';
const ID = '11111111-1111-4111-8111-111111111111';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('audadd');
}, 60_000);

afterAll(async () => {
  await removeTestOrg(org);
});

const withoutAudience: Array<[string, string, object]> = [
  ['Slack picker', `/api/connectors/slack/connections/${ID}/channels`, { channelIds: ['C1'] }],
  ['Telegram invite', '/api/connectors/telegram/invite', {}],
  ['Telegram manual add', '/api/connectors/telegram/channels', { chatId: '-1', chatName: 'G' }],
  [
    'Discord webhook',
    '/api/connectors/discord/webhook-connect',
    { webhookUrl: 'https://discord.com/api/webhooks/1/x' },
  ],
  ['Discord server sync', `/api/connectors/discord/connections/${ID}/sync`, {}],
  [
    'Teams webhook',
    '/api/connectors/teams/connect',
    { webhookUrl: 'https://x.webhook.office.com/a', channelName: 'n' },
  ],
  [
    'Teams picker',
    '/api/connectors/teams/oauth/connect',
    { session: 's', teamId: 't', teamName: 'T', channelId: 'c', channelName: 'n' },
  ],
  [
    'Google Chat webhook',
    '/api/connectors/google-chat/connect',
    { webhookUrl: 'https://chat.googleapis.com/v1/spaces/A', spaceName: 'S' },
  ],
  [
    'Google Chat picker',
    '/api/connectors/google-chat/oauth/connect',
    { session: 's', spaceName: 'spaces/A', displayName: 'S' },
  ],
  ['WhatsApp', '/api/connectors/whatsapp/connect', { phoneNumberId: '1', accessToken: 't', phoneNumber: '+4477' }],
  ['LINE', '/api/connectors/line/connect', { channelAccessToken: 't', channelName: 'n', chatId: 'c' }],
  [
    'Mattermost',
    '/api/connectors/mattermost/connect',
    { serverUrl: 'https://chat.example.com', botToken: 't', channelId: 'c' },
  ],
  [
    'Rocket.Chat',
    '/api/connectors/rocketchat/connect',
    { serverUrl: 'https://chat.example.com', botToken: 't', userId: 'u', channelId: 'c' },
  ],
  ['email contacts', '/api/import/:space/email-contacts', { contacts: [{ email: 'a@b.com' }] }],
  ['SMS contacts', '/api/import/:space/sms-contacts', { contacts: [{ phone: '4155550100' }] }],
];

describe('adding a channel without an audience', () => {
  it.each(withoutAudience)('%s is refused', async (_name, path, body) => {
    const res = await org.call('POST', path.replace(':space', org.spaceId), body);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(REFUSAL);
  });

  it.each(withoutAudience)('%s is refused with an empty list', async (_name, path, body) => {
    const res = await org.call('POST', path.replace(':space', org.spaceId), { ...body, audiences: [] });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(REFUSAL);
  });
});

describe('importing contacts with an audience', () => {
  it('creates the audience and puts each new channel in it', async () => {
    await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'email', name: 'Email', status: 'active', meta: {} });
    const res = await org.call('POST', `/api/import/${org.spaceId}/email-contacts`, {
      contacts: [{ email: 'a@acme.com' }, { email: 'b@acme.com' }],
      audiences: ['Exchanges'],
    });
    expect(await res.json()).toMatchObject({ imported: 2, skipped: 0 });
    const listed = (await (await org.call('GET', '/api/channels')).json()) as {
      channels: { audiences: { name: string }[] }[];
    };
    expect(listed.channels.map((c) => c.audiences.map((a) => a.name))).toEqual([['Exchanges'], ['Exchanges']]);
  });
});
