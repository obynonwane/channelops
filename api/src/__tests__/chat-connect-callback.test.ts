/** Connecting Mattermost or Rocket.Chat answers with the address the chat server should call. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../services/mattermost-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectMattermostServer: vi.fn().mockResolvedValue({
    connectionId: 'c1',
    channelId: 'ch1',
    serverVersion: '9.0',
    webhookSecret: 'secret-1',
  }),
}));
vi.mock('../services/rocketchat-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectRocketchatServer: vi.fn().mockResolvedValue({
    connectionId: 'c2',
    channelId: 'ch2',
    serverVersion: '6.0',
    webhookSecret: 'secret-2',
  }),
}));

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('chat-connect-callback');
});

afterAll(async () => {
  await removeTestOrg(org);
  vi.unstubAllEnvs();
});

const body = {
  serverUrl: 'https://chat.example.com',
  botToken: 'tok',
  userId: 'u1',
  channelId: 'r1',
  channelName: 'general',
  audiences: ['Partners'],
};

describe.each(['mattermost', 'rocketchat'])('POST /api/connectors/%s/connect', (platform) => {
  it("answers with the api's own address for the webhook, without a doubled slash", async () => {
    vi.stubEnv('APP_URL', 'https://api.example.test/');
    const res = await org.call('POST', `/api/connectors/${platform}/connect`, body);
    expect(res.status).toBe(201);
    expect(((await res.json()) as { webhookCallbackUrl: string }).webhookCallbackUrl).toBe(
      `https://api.example.test/webhooks/${platform}`,
    );
  });
});
