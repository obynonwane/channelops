/** Only an org owner or admin can issue a new inbound secret for a Mattermost or Rocket.Chat connection. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let viewer: TestMember;
const connectionIds: Record<string, string> = {};

beforeAll(async () => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'test-key-for-chat-secret-role');
  org = await signUpTestOrg('chat-secret-owner');
  viewer = await addTestMember(org, 'chat-secret-viewer', 'space_viewer');
  for (const platform of ['mattermost', 'rocketchat']) {
    const [row] = await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform, name: platform, meta: {} })
      .returning();
    connectionIds[platform] = row!.id;
  }
});

afterAll(async () => {
  await viewer.remove();
  await removeTestOrg(org);
  vi.unstubAllEnvs();
});

describe.each(['mattermost', 'rocketchat'])('POST /api/connectors/%s/connections/:id/webhook-secret', (platform) => {
  const url = () => `/api/connectors/${platform}/connections/${connectionIds[platform]}/webhook-secret`;

  it('gives the org owner a new secret', async () => {
    const res = await org.call('POST', url());
    expect(res.status).toBe(200);
    expect(((await res.json()) as { webhookSecret: string }).webhookSecret).toMatch(/./);
  });

  it('also gives the address the chat server should call, from the api URL', async () => {
    vi.stubEnv('APP_URL', 'https://api.example.test');
    const res = await org.call('POST', url());
    expect(((await res.json()) as { webhookCallbackUrl: string }).webhookCallbackUrl).toBe(
      `https://api.example.test/webhooks/${platform}`,
    );
  });

  it('gives a different secret each time', async () => {
    const first = (await (await org.call('POST', url())).json()) as { webhookSecret: string };
    const second = (await (await org.call('POST', url())).json()) as { webhookSecret: string };
    expect(second.webhookSecret).not.toBe(first.webhookSecret);
  });

  it('refuses a member who is not an org owner or admin', async () => {
    expect((await viewer.call('POST', url())).status).toBe(403);
  });
});
