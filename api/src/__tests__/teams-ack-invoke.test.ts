/**
 * A tap on the Confirm button of a Teams announcement records the partner's confirmation, and only when it comes from
 * one of that partner's own Teams channels.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-teams-ack-tests');

const getAck = vi.fn();
const markAck = vi.fn();
const listChannelsOnPlatform = vi.fn();
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../repositories/ack.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAckByTokenAcrossOrgs: getAck,
  markAckAcknowledgedByToken: markAck,
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listChannelsOnPlatformAcrossOrgs: listChannelsOnPlatform,
}));

const { app } = await import('../app.js');

const TOKEN = 'a'.repeat(32);
const tap = (overrides: Record<string, unknown> = {}) =>
  app.request('/webhooks/teams', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'invoke',
      value: { action: 'confirm', token: TOKEN },
      channelData: { teamsChannelId: '19:abc@thread.tacv2', team: { id: '19:team@thread.tacv2' } },
      conversation: { id: '19:abc@thread.tacv2', tenantId: 't-1' },
      ...overrides,
    }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue({ ok: true });
  getAck.mockResolvedValue({ partnerId: 'p-1', status: 'pending' });
  listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-1', partnerId: 'p-1', platformConnectionId: 'c-1' }]);
});

describe('Teams Confirm button', () => {
  it("records the confirmation for the partner's own Teams channel and does not call the ack page", async () => {
    const res = await tap();
    expect(res.status).toBe(200);
    expect(markAck).toHaveBeenCalledWith(expect.anything(), TOKEN, 'teams');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('records nothing when the tap comes from a channel of another partner', async () => {
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-9', partnerId: 'p-2', platformConnectionId: 'c-1' }]);
    expect((await tap()).status).toBe(200);
    expect(markAck).not.toHaveBeenCalled();
  });

  it('records nothing for an unknown token or a token that is not 32 hex characters', async () => {
    getAck.mockResolvedValue(undefined);
    await tap();
    await tap({ value: { action: 'confirm', token: 'short' } });
    expect(markAck).not.toHaveBeenCalled();
  });

  it('records nothing again for a confirmation that is already recorded', async () => {
    getAck.mockResolvedValue({ partnerId: 'p-1', status: 'acknowledged' });
    await tap();
    expect(markAck).not.toHaveBeenCalled();
  });
});
