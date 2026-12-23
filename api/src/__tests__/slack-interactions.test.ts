/**
 * A tap on the Confirm button of a Slack message records the confirmation, and only when the request is signed by Slack and
 * comes from a channel that belongs to that confirmation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { createHmac } from 'crypto';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-slack-interactions');

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const getAck = vi.fn();
const markAck = vi.fn();
const listChannelsOnPlatform = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/ack.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAckByTokenAcrossOrgs: getAck,
  markAckAcknowledgedByToken: markAck,
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listChannelsOnPlatformAcrossOrgs: listChannelsOnPlatform,
  findMonitoredChannelsAcrossOrgs: vi.fn().mockResolvedValue([]),
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));

const { slackRoute } = await import('../routes/connectors/slack.js');
const app = new Hono().route('/s', slackRoute);

const SECRET = 'interactions-signing-secret';
const TOKEN = 'b'.repeat(32);
const RESPONSE_URL = 'https://hooks.slack.com/actions/T1/1/abc';

const click = (over: Record<string, unknown> = {}) => ({
  type: 'block_actions',
  response_url: RESPONSE_URL,
  channel: { id: 'C1' },
  actions: [{ action_id: 'confirm_ack', value: TOKEN }],
  message: {
    text: 'Hello',
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: 'Hello' } },
      { type: 'actions', elements: [{ type: 'button' }] },
    ],
  },
  ...over,
});

function post(payload: unknown, opts: { secret?: string; timestamp?: number } = {}) {
  const raw = new URLSearchParams({ payload: JSON.stringify(payload) }).toString();
  const ts = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  const signature =
    'v0=' +
    createHmac('sha256', opts.secret ?? SECRET)
      .update(`v0:${ts}:${raw}`)
      .digest('hex');
  return app.request('/s/interactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'x-slack-request-timestamp': ts,
      'x-slack-signature': signature,
    },
    body: raw,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('SLACK_SIGNING_SECRET', SECRET);
  mockFetch.mockResolvedValue({ ok: true });
  getAck.mockResolvedValue({ partnerId: 'p-1', channelId: 'ch-1', status: 'pending' });
  listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-1', partnerId: 'p-1' }]);
});

describe('Slack Confirm button', () => {
  it('records a Slack confirmation and replaces the button with "Confirmed", keeping the message', async () => {
    const res = await post(click());
    expect(res.status).toBe(200);
    expect(markAck).toHaveBeenCalledWith(expect.anything(), TOKEN, 'slack');
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledOnce());
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe(RESPONSE_URL);
    const body = JSON.parse(String(init.body)) as { replace_original: boolean; blocks: { type: string }[] };
    expect(body.replace_original).toBe(true);
    expect(body.blocks.map((b) => b.type)).toEqual(['section', 'context']);
  });

  it('answers 401 and records nothing when the signature is wrong', async () => {
    const res = await post(click(), { secret: 'someone-elses-secret' });
    expect(res.status).toBe(401);
    expect(markAck).not.toHaveBeenCalled();
    expect(getAck).not.toHaveBeenCalled();
  });

  it('answers 401 for a request that is too old', async () => {
    const res = await post(click(), { timestamp: Math.floor(Date.now() / 1000) - 3600 });
    expect(res.status).toBe(401);
    expect(markAck).not.toHaveBeenCalled();
  });

  it('answers 503 when Slack signing is not set up', async () => {
    vi.stubEnv('SLACK_SIGNING_SECRET', '');
    delete process.env['SLACK_SIGNING_SECRET'];
    expect((await post(click())).status).toBe(503);
  });

  it('records nothing when the tap comes from a channel of another partner', async () => {
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-9', partnerId: 'p-2' }]);
    const res = await post(click());
    expect(res.status).toBe(200);
    expect(markAck).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('records nothing for an unknown token', async () => {
    getAck.mockResolvedValue(undefined);
    expect((await post(click())).status).toBe(200);
    expect(markAck).not.toHaveBeenCalled();
  });

  it('records nothing for a value that is not a token', async () => {
    await post(click({ actions: [{ action_id: 'confirm_ack', value: 'nope' }] }));
    expect(getAck).not.toHaveBeenCalled();
  });

  it('ignores other buttons', async () => {
    await post(click({ actions: [{ action_id: 'something_else', value: TOKEN }] }));
    expect(markAck).not.toHaveBeenCalled();
  });

  it('confirms a channel with no partner only from that channel', async () => {
    getAck.mockResolvedValue({ partnerId: null, channelId: 'ch-1', status: 'pending' });
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-1', partnerId: null }]);
    await post(click());
    expect(markAck).toHaveBeenCalledOnce();

    markAck.mockClear();
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-2', partnerId: null }]);
    await post(click());
    expect(markAck).not.toHaveBeenCalled();
  });

  it('does not record twice, and still swaps the button', async () => {
    getAck.mockResolvedValue({ partnerId: 'p-1', channelId: 'ch-1', status: 'acknowledged' });
    await post(click());
    expect(markAck).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledOnce());
  });

  it('never posts to an address that is not Slack', async () => {
    await post(click({ response_url: 'https://evil.example.com/x' }));
    expect(markAck).toHaveBeenCalledOnce();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
