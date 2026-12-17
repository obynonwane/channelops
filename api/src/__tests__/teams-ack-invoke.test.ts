/**
 * A tap on the Confirm button of a Teams announcement records the partner's confirmation, and only when it comes from
 * one of that partner's own Teams channels.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-teams-ack-tests');
vi.stubEnv('TEAMS_BOT_SECRET', Buffer.from('teams-bot-secret').toString('base64'));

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
const { createHmac } = await import('node:crypto');

const TOKEN = 'a'.repeat(32);
const CHANNEL = '19:abc@thread.tacv2';
const TEAM_GUID = '3f2b8c1e-5d4a-4e7b-9c6d-1a2b3c4d5e6f';
const STORED_ID = `${TEAM_GUID}:${CHANNEL}`;
const tap = (overrides: Record<string, unknown> = {}, signed = true) => {
  const body = JSON.stringify({
    type: 'invoke',
    value: { action: 'confirm', token: TOKEN },
    channelData: { teamsChannelId: CHANNEL, team: { id: '19:team@thread.tacv2', aadGroupId: TEAM_GUID } },
    conversation: { id: CHANNEL, tenantId: 't-1' },
    ...overrides,
  });
  const signature = createHmac('sha256', Buffer.from('teams-bot-secret')).update(body).digest('base64');
  return app.request('/webhooks/teams', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(signed && { Authorization: `HMAC ${signature}` }) },
    body,
  });
};
const reply = async (res: Response) => ((await res.json()) as { value: string }).value;

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue({ ok: true });
  getAck.mockResolvedValue({ partnerId: 'p-1', status: 'pending' });
  listChannelsOnPlatform.mockImplementation(async (_db: unknown, _platform: string, externalId: string) =>
    externalId === STORED_ID ? [{ id: 'ch-1', partnerId: 'p-1', platformConnectionId: 'c-1' }] : [],
  );
});

describe('Teams Confirm button', () => {
  it("records the confirmation for the partner's own Teams channel and does not call the ack page", async () => {
    const res = await tap();
    expect(res.status).toBe(200);
    expect(await reply(res)).toBe('Thank you, confirmed.');
    expect(markAck).toHaveBeenCalledWith(expect.anything(), TOKEN, 'teams');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('records nothing when the tap comes from a channel of another partner', async () => {
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-9', partnerId: 'p-2', platformConnectionId: 'c-1' }]);
    expect(await reply(await tap())).toBe('This confirmation is no longer valid.');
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
    expect(await reply(await tap())).toBe('Already confirmed. Thank you.');
    expect(markAck).not.toHaveBeenCalled();
  });

  it('records nothing for a tap that is not signed, even with a valid token and channel', async () => {
    expect(await reply(await tap({}, false))).toBe('This confirmation is no longer valid.');
    expect(markAck).not.toHaveBeenCalled();
  });

  it('answers with a plain message when the confirmation cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    markAck.mockRejectedValue(new Error('db down'));
    const res = await tap();
    expect(res.status).toBe(200);
    expect(await reply(res)).toBe('Something went wrong. Please try again.');
  });
});
