/**
 * Integration tests for the Slack Events API endpoint.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'crypto';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const mockFindFirst = vi.fn();
const mockFindMany = vi.fn();
const mockPlatformConnFindFirst = vi.fn().mockResolvedValue({ id: 'conn-1', orgId: 'org-1' });
vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      channels: { findFirst: mockFindFirst, findMany: mockFindMany },
      platformConnections: { findFirst: mockPlatformConnFindFirst },
    },
  }),
}));

vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { app } from '../app.js';

const SIGNING_SECRET = 'events-test-secret';

/** Posts a correctly signed Slack event. */
async function post(body: unknown): Promise<Response> {
  const raw = JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  return await app.fetch(
    new Request('http://localhost/api/connectors/slack/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-slack-request-timestamp': ts,
        'x-slack-signature': 'v0=' + createHmac('sha256', SIGNING_SECRET).update(`v0:${ts}:${raw}`).digest('hex'),
      },
      body: raw,
    }),
  );
}

/** A channel row as the database returns it; the mocks answer both the first-match and the all-matches lookups. */
function givenChannels(...rows: Array<Record<string, unknown>>) {
  mockFindFirst.mockResolvedValue(rows[0] ?? null);
  mockFindMany.mockResolvedValue(rows);
}

beforeEach(() => {
  vi.stubEnv('SLACK_SIGNING_SECRET', SIGNING_SECRET);
  givenChannels();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('POST /api/connectors/slack/events', () => {
  it('responds to URL verification challenge', async () => {
    const res = await post({ type: 'url_verification', challenge: 'abc123' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { challenge: string };
    expect(body.challenge).toBe('abc123');
  });

  it('returns ok for non-message event', async () => {
    const res = await post({ type: 'event_callback', event: { type: 'channel_created' } });
    expect(res.status).toBe(200);
  });

  it('ignores bot messages', async () => {
    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C001', user: 'U001', bot_id: 'B001', text: 'hi', ts: '1.0' },
    });
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ingests from monitored channels', async () => {
    givenChannels({
      id: 'chan-s-1',
      orgId: 'org-1',
      monitor: true,
      externalId: 'C001',
      platform: 'slack',
      platformConnectionId: 'conn-1',
    });

    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C001', user: 'U100', text: 'Help needed', ts: '1700000001.1' },
    });

    expect(ingestMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        platform: 'slack',
        externalChannelId: 'C001',
        body: 'Help needed',
        externalMsgId: '1700000001.1',
      }),
    );
  });

  it('drops a message for a connection that was disconnected', async () => {
    givenChannels({
      id: 'chan-s-1',
      orgId: 'org-1',
      monitor: true,
      externalId: 'C001',
      platform: 'slack',
      platformConnectionId: 'conn-1',
    });
    mockPlatformConnFindFirst.mockResolvedValueOnce({ id: 'conn-1', orgId: 'org-1', status: 'disconnected' });

    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C001', user: 'U100', text: 'Still here', ts: '1700000003.1' },
    });
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('does not ingest from non-monitored channels', async () => {
    givenChannels();

    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C002', user: 'U200', text: 'Hello', ts: '1700000002.1' },
    });
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('attributes the message to the organisation that owns the channel', async () => {
    mockPlatformConnFindFirst.mockResolvedValueOnce({ id: 'conn-2', orgId: 'org-2' });
    givenChannels({ id: 'chan-s-3', orgId: 'org-2', monitor: true, platformConnectionId: 'conn-2' });
    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C003', user: 'U3', text: 'hi', ts: '3.1' },
    });
    expect(ingestMessage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ orgId: 'org-2' }));
  });

  it('stores a message once for each organisation that monitors the same channel', async () => {
    mockFindMany.mockResolvedValue([
      { id: 'a', orgId: 'org-1', platformConnectionId: 'conn-1' },
      { id: 'b', orgId: 'org-2', platformConnectionId: 'conn-2' },
    ]);
    mockPlatformConnFindFirst
      .mockResolvedValueOnce({ id: 'conn-1', orgId: 'org-1' })
      .mockResolvedValueOnce({ id: 'conn-2', orgId: 'org-2' });
    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C004', user: 'U4', text: 'hi', ts: '4.1' },
    });
    expect(ingestMessage).toHaveBeenCalledTimes(2);
    expect(
      vi
        .mocked(ingestMessage)
        .mock.calls.map((c) => c[1].orgId)
        .sort(),
    ).toEqual(['org-1', 'org-2']);
  });

  it('still skips an organisation whose connection is disconnected and stores for the other', async () => {
    mockFindMany.mockResolvedValue([
      { id: 'a', orgId: 'org-1', platformConnectionId: 'conn-1' },
      { id: 'b', orgId: 'org-2', platformConnectionId: 'conn-2' },
    ]);
    mockPlatformConnFindFirst
      .mockResolvedValueOnce({ id: 'conn-1', orgId: 'org-1', status: 'disconnected' })
      .mockResolvedValueOnce({ id: 'conn-2', orgId: 'org-2' });
    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C005', user: 'U5', text: 'hi', ts: '5.1' },
    });
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ orgId: 'org-2' }));
  });

  it('keeps storing for the other organisation when one organisation fails, and still answers 200', async () => {
    mockFindMany.mockResolvedValue([
      { id: 'a', orgId: 'org-1', platformConnectionId: 'conn-1' },
      { id: 'b', orgId: 'org-2', platformConnectionId: 'conn-2' },
    ]);
    mockPlatformConnFindFirst
      .mockResolvedValueOnce({ id: 'conn-1', orgId: 'org-1' })
      .mockResolvedValueOnce({ id: 'conn-2', orgId: 'org-2' });
    const { ingestMessage } = await import('../services/monitoring.js');
    vi.mocked(ingestMessage).mockRejectedValueOnce(new Error('classifier down'));
    const res = await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C006', user: 'U6', text: 'hi', ts: '6.1' },
    });
    expect(res.status).toBe(200);
    expect(ingestMessage).toHaveBeenCalledTimes(2);
  });

  it('returns 200 for unknown type', async () => {
    const res = await post({ type: 'something_new' });
    expect(res.status).toBe(200);
  });
});

function makeSlackSig(secret: string, timestamp: string, body: string): string {
  return 'v0=' + createHmac('sha256', secret).update(`v0:${timestamp}:${body}`).digest('hex');
}

describe('POST /api/connectors/slack/events - signature verification', () => {
  const SECRET = 'test-signing-secret';

  afterEach(() => {
    delete process.env['SLACK_SIGNING_SECRET'];
    vi.clearAllMocks();
  });

  it('accepts requests with a valid signature', async () => {
    process.env['SLACK_SIGNING_SECRET'] = SECRET;
    const ts = String(Math.floor(Date.now() / 1000));
    const payload = JSON.stringify({ type: 'url_verification', challenge: 'xyz' });
    const sig = makeSlackSig(SECRET, ts, payload);
    const res = await app.fetch(
      new Request('http://localhost/api/connectors/slack/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-slack-request-timestamp': ts,
          'x-slack-signature': sig,
        },
        body: payload,
      }),
    );
    expect(res.status).toBe(200);
  });

  it('returns 403 for an invalid signature', async () => {
    process.env['SLACK_SIGNING_SECRET'] = SECRET;
    const ts = String(Math.floor(Date.now() / 1000));
    const res = await app.fetch(
      new Request('http://localhost/api/connectors/slack/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-slack-request-timestamp': ts,
          'x-slack-signature': 'v0=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
        },
        body: JSON.stringify({ type: 'url_verification', challenge: 'xyz' }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it('returns 400 for a stale timestamp (> 5 min old)', async () => {
    process.env['SLACK_SIGNING_SECRET'] = SECRET;
    const ts = String(Math.floor(Date.now() / 1000) - 400);
    const body = JSON.stringify({ type: 'url_verification', challenge: 'xyz' });
    const sig = makeSlackSig(SECRET, ts, body);
    const res = await app.fetch(
      new Request('http://localhost/api/connectors/slack/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-slack-request-timestamp': ts,
          'x-slack-signature': sig,
        },
        body,
      }),
    );
    expect(res.status).toBe(400);
  });

  it('refuses every event while SLACK_SIGNING_SECRET is not set, so an unsigned event cannot be forged', async () => {
    vi.stubEnv('SLACK_SIGNING_SECRET', '');
    givenChannels({ id: 'chan-s-1', orgId: 'org-1', monitor: true, platformConnectionId: 'conn-1' });
    const res = await app.fetch(
      new Request('http://localhost/api/connectors/slack/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'event_callback',
          event: { type: 'message', channel: 'C001', user: 'U1', text: 'forged', ts: '1.1' },
        }),
      }),
    );
    expect(res.status).toBe(503);
    const { ingestMessage } = await import('../services/monitoring.js');
    expect(ingestMessage).not.toHaveBeenCalled();
  });
});
