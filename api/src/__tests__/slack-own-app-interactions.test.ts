import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';

const { getSlack, getAck, markAck, channelsOn } = vi.hoisted(() => ({
  getSlack: vi.fn(),
  getAck: vi.fn(),
  markAck: vi.fn(),
  channelsOn: vi.fn(),
}));

vi.mock('../queues.js', () => ({ channelHealthQueue: { add: vi.fn() } }));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));
vi.mock('../repositories/platform-connections.js', () => ({
  getSlackConnectionAcrossOrgs: getSlack,
  setConnectionsRevokedAcrossOrgs: vi.fn(),
}));
vi.mock('../repositories/ack.js', () => ({ getAckByTokenAcrossOrgs: getAck, markAckAcknowledgedByToken: markAck }));
vi.mock('../repositories/channels.js', () => ({
  listChannelIdsForConnectionsAcrossOrgs: vi.fn(),
  findChannelByExternalId: vi.fn(),
  listChannelsOnPlatformAcrossOrgs: channelsOn,
}));

import { encryptSecret } from '../lib/secrets.js';
import { handleOwnAppInteraction } from '../services/slack-own-app-events.js';

const db = {} as never;
const TOKEN = 'a'.repeat(32);
const meta = (signingSecret: string) => ({
  ownApp: true,
  clientId: 'client-1',
  clientSecret: encryptSecret('client-secret'),
  signingSecret: encryptSecret(signingSecret),
});

function tap(secret: string, age = 0, token = TOKEN) {
  const payload = JSON.stringify({
    type: 'block_actions',
    response_url: 'https://hooks.slack.com/actions/T1/1/x',
    channel: { id: 'C1' },
    actions: [{ action_id: 'confirm_ack', value: token }],
  });
  const rawBody = new URLSearchParams({ payload }).toString();
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  const signature = 'v0=' + createHmac('sha256', secret).update(`v0:${timestamp}:${rawBody}`).digest('hex');
  return { connectionId: 'conn-a', rawBody, timestamp, signature };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-own-apps');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  getSlack.mockResolvedValue({ id: 'conn-a', orgId: 'org-a', meta: meta('secret-a') });
  getAck.mockResolvedValue({ status: 'pending', partnerId: null, channelId: 'ch-1' });
  channelsOn.mockResolvedValue([{ id: 'ch-1', orgId: 'org-a', partnerId: null }]);
});

describe('handleOwnAppInteraction', () => {
  it('records the confirmation for a tap signed with the app own secret', async () => {
    const result = await handleOwnAppInteraction(db, tap('secret-a'));
    expect(result.status).toBe(200);
    expect(markAck).toHaveBeenCalledWith(db, TOKEN, 'slack');
  });

  it("rejects a tap signed with another app's secret, before reading it", async () => {
    expect((await handleOwnAppInteraction(db, tap('secret-b'))).status).toBe(403);
    expect(getAck).not.toHaveBeenCalled();
    expect(markAck).not.toHaveBeenCalled();
  });

  it('rejects an old tap', async () => {
    expect((await handleOwnAppInteraction(db, tap('secret-a', 3600))).status).toBe(400);
    expect(markAck).not.toHaveBeenCalled();
  });

  it('says nothing about an unknown address or a shared app', async () => {
    getSlack.mockResolvedValue(null);
    expect((await handleOwnAppInteraction(db, tap('secret-a'))).status).toBe(404);
    getSlack.mockResolvedValue({ id: 'conn-a', orgId: 'org-a', meta: { token: 'x' } });
    expect((await handleOwnAppInteraction(db, tap('secret-a'))).status).toBe(404);
  });

  it("does not confirm another organisation's confirmation, even with its token and channel", async () => {
    channelsOn.mockResolvedValue([{ id: 'ch-1', orgId: 'org-b', partnerId: null }]);
    const result = await handleOwnAppInteraction(db, tap('secret-a'));
    expect(result.status).toBe(200);
    expect(markAck).not.toHaveBeenCalled();
  });

  it('ignores a tap that is not a Confirm tap or has a malformed token', async () => {
    await handleOwnAppInteraction(db, tap('secret-a', 0, 'not-a-token'));
    expect(markAck).not.toHaveBeenCalled();
  });
});
