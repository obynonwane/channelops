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
const mockPlatformConnFindFirst = vi.fn().mockResolvedValue({ id: 'conn-1', orgId: 'org-1' });
vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      channels: { findFirst: mockFindFirst },
      platformConnections: { findFirst: mockPlatformConnFindFirst },
    },
  }),
}));

vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { app } from '../app.js';

async function post(body: unknown): Promise<Response> {
  return await app.fetch(
    new Request('http://localhost/api/connectors/slack/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  mockFindFirst.mockResolvedValue(null);
});

afterEach(() => {
  vi.clearAllMocks();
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
    mockFindFirst.mockResolvedValue({
      id: 'chan-s-1',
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

  it('does not ingest from non-monitored channels', async () => {
    mockFindFirst.mockResolvedValue({
      id: 'chan-s-2',
      monitor: false,
      externalId: 'C002',
      platform: 'slack',
      platformConnectionId: 'conn-1',
    });

    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      type: 'event_callback',
      event: { type: 'message', channel: 'C002', user: 'U200', text: 'Hello', ts: '1700000002.1' },
    });
    expect(ingestMessage).not.toHaveBeenCalled();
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

  it('skips verification when SLACK_SIGNING_SECRET is not set', async () => {
    delete process.env['SLACK_SIGNING_SECRET'];
    const res = await app.fetch(
      new Request('http://localhost/api/connectors/slack/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'url_verification', challenge: 'abc' }),
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { challenge: string };
    expect(data.challenge).toBe('abc');
  });
});
