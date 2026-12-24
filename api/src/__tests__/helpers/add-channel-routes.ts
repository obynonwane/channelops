export const ADD_CHANNEL_ID = '11111111-1111-4111-8111-111111111111';
const ID = ADD_CHANNEL_ID;

/** Every route that adds a chat channel, with a body that is valid except for the audience. Email and SMS contact imports are bulk and live only. */
export const addChannelRoutes: Array<[string, string, object]> = [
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
];
