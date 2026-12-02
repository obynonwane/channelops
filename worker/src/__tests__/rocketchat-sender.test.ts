/**
 * Unit tests for the Rocket.Chat sender.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
  createDb: vi.fn(),
  channels: {},
  platformConnections: {},
}));

import { sendRocketchatMessage } from '../senders/rocketchat.js';

describe('Rocket.Chat sender — REST API mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ message: { _id: 'rc-post-1' } }),
      text: async () => 'ok',
    });
  });

  it('posts to /api/v1/chat.postMessage with bot token and userId', async () => {
    const result = await sendRocketchatMessage(
      'bot-token-abc',
      { title: 'Update', text: 'Hello team' },
      { serverUrl: 'https://rocket.example.com', channelId: 'channel-id-1', userId: 'user-1' },
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://rocket.example.com/api/v1/chat.postMessage');
    expect(init.method).toBe('POST');

    const headers = init.headers as Record<string, string>;
    expect(headers['X-Auth-Token']).toBe('bot-token-abc');
    expect(headers['X-User-Id']).toBe('user-1');
    expect(result.messageId).toBe('rc-post-1');
  });

  it('sends correct roomId and text in body', async () => {
    await sendRocketchatMessage(
      'tok',
      { title: 'Announcement', text: 'Body here' },
      { serverUrl: 'https://rc.example.com', channelId: 'room-abc', userId: 'uid' },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { roomId: string; text: string };
    expect(body.roomId).toBe('room-abc');
    expect(body.text).toContain('Announcement');
    expect(body.text).toContain('Body here');
  });

  it('formats title as bold Markdown', async () => {
    await sendRocketchatMessage(
      'tok',
      { title: 'Partner Update', text: 'See details' },
      { serverUrl: 'https://rc.example.com', channelId: 'c1', userId: 'uid' },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: string };
    expect(body.text).toContain('**Partner Update**');
  });

  it('strips trailing slash from serverUrl', async () => {
    await sendRocketchatMessage(
      'tok',
      { title: 'T', text: 'B' },
      { serverUrl: 'https://rc.example.com/', channelId: 'c1', userId: 'uid' },
    );

    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toBe('https://rc.example.com/api/v1/chat.postMessage');
    expect(url).not.toContain('//api');
  });

  it('includes attachment URLs in message text', async () => {
    await sendRocketchatMessage(
      'tok',
      { title: 'Files', text: 'Attached docs', attachmentUrls: ['https://r2.example.com/file.pdf'] },
      { serverUrl: 'https://rc.example.com', channelId: 'c1', userId: 'uid' },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: string };
    expect(body.text).toContain('https://r2.example.com/file.pdf');
  });

  it('throws on Rocket.Chat API 403 error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => 'Unauthorized',
    });

    await expect(
      sendRocketchatMessage(
        'tok',
        { title: 'T', text: 'B' },
        { serverUrl: 'https://rc.example.com', channelId: 'c1', userId: 'uid' },
      ),
    ).rejects.toThrow('Rocket.Chat send error 403');
  });

  it('throws on 500 server error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    });

    await expect(
      sendRocketchatMessage(
        'tok',
        { title: 'T', text: 'B' },
        { serverUrl: 'https://rc.example.com', channelId: 'c1', userId: 'uid' },
      ),
    ).rejects.toThrow('Rocket.Chat send error 500');
  });
});

describe('Rocket.Chat sender — webhook/legacy mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({}),
      text: async () => 'ok',
    });
  });
  afterEach(() => {
    delete process.env['APP_NAME'];
  });

  it('posts to webhook URL directly when no serverUrl/channelId', async () => {
    const webhookUrl = 'https://rocket.example.com/hooks/abc123';
    await sendRocketchatMessage(webhookUrl, { title: 'Update', text: 'Body' });

    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toBe(webhookUrl);
  });

  it('sends username in webhook payload', async () => {
    process.env['APP_NAME'] = 'RocketBot';
    const webhookUrl = 'https://rc.example.com/hooks/xyz';
    await sendRocketchatMessage(webhookUrl, { title: 'T', text: 'B' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { username: string };
    expect(body.username).toBe('RocketBot');
  });

  it('returns generated messageId in webhook mode', async () => {
    const result = await sendRocketchatMessage('https://rc.example.com/hooks/abc', { title: 'T', text: 'B' });
    expect(result.messageId).toMatch(/^rc-/);
  });

  it('throws on webhook HTTP error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'Bad Request',
    });

    await expect(sendRocketchatMessage('https://rc.example.com/hooks/abc', { title: 'T', text: 'B' })).rejects.toThrow(
      'Rocket.Chat send error 400',
    );
  });
});
