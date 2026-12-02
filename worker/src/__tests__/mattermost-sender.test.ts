/**
 * Unit tests for the Mattermost sender.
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

import { sendMattermostMessage } from '../senders/mattermost.js';

describe('Mattermost sender — REST API mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'mm-post-1' }),
      text: async () => 'ok',
    });
  });

  it('posts to /api/v4/posts endpoint with bot token', async () => {
    const result = await sendMattermostMessage(
      'bot-token-abc',
      { title: 'Update', text: 'Hello team' },
      { serverUrl: 'https://mattermost.example.com', channelId: 'channel-id-1' },
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://mattermost.example.com/api/v4/posts');
    expect(init.method).toBe('POST');

    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer bot-token-abc');
    expect(result.messageId).toBe('mm-post-1');
  });

  it('sends correct channel_id and message in body', async () => {
    await sendMattermostMessage(
      'bot-tok',
      { title: 'Announcement', text: 'Body here' },
      { serverUrl: 'https://mm.example.com', channelId: 'chan-123' },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { channel_id: string; message: string };
    expect(body.channel_id).toBe('chan-123');
    expect(body.message).toContain('Announcement');
    expect(body.message).toContain('Body here');
  });

  it('formats title as Markdown H4 heading', async () => {
    await sendMattermostMessage(
      'tok',
      { title: 'Partner Update', text: 'See details' },
      { serverUrl: 'https://mm.example.com', channelId: 'c1' },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { message: string };
    expect(body.message).toContain('#### Partner Update');
  });

  it('strips trailing slash from serverUrl', async () => {
    await sendMattermostMessage(
      'tok',
      { title: 'T', text: 'B' },
      { serverUrl: 'https://mm.example.com/', channelId: 'c1' },
    );

    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toBe('https://mm.example.com/api/v4/posts');
    expect(url).not.toContain('//api');
  });

  it('includes attachment URLs in message text', async () => {
    await sendMattermostMessage(
      'tok',
      { title: 'Files', text: 'Attached docs', attachmentUrls: ['https://r2.example.com/file.pdf'] },
      { serverUrl: 'https://mm.example.com', channelId: 'c1' },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { message: string };
    expect(body.message).toContain('https://r2.example.com/file.pdf');
  });

  it('throws on Mattermost API error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => 'Forbidden',
    });

    await expect(
      sendMattermostMessage('tok', { title: 'T', text: 'B' }, { serverUrl: 'https://mm.example.com', channelId: 'c1' }),
    ).rejects.toThrow('Mattermost send error 403');
  });

  it('throws on 500 server error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    });

    await expect(
      sendMattermostMessage('tok', { title: 'T', text: 'B' }, { serverUrl: 'https://mm.example.com', channelId: 'c1' }),
    ).rejects.toThrow('Mattermost send error 500');
  });
});

describe('Mattermost sender — webhook/legacy mode', () => {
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
    const webhookUrl = 'https://mattermost.example.com/hooks/abc123';
    await sendMattermostMessage(webhookUrl, { title: 'Update', text: 'Body' });

    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toBe(webhookUrl);
  });

  it('sends username in webhook payload', async () => {
    process.env['APP_NAME'] = 'ChannelOpsBot';
    const webhookUrl = 'https://mm.example.com/hooks/xyz';
    await sendMattermostMessage(webhookUrl, { title: 'T', text: 'B' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { username: string };
    expect(body.username).toBe('ChannelOpsBot');
  });

  it('returns generated messageId in webhook mode', async () => {
    const result = await sendMattermostMessage('https://mm.example.com/hooks/abc', { title: 'T', text: 'B' });
    expect(result.messageId).toMatch(/^mm-/);
  });

  it('throws on webhook HTTP error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'Bad Request',
    });

    await expect(sendMattermostMessage('https://mm.example.com/hooks/abc', { title: 'T', text: 'B' })).rejects.toThrow(
      'Mattermost send error 400',
    );
  });
});
