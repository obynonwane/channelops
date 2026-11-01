/**
 * Unit tests for the LINE sender.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
  createDb: vi.fn(),
  channels: {},
  platformConnections: {},
}));

import { sendLineMessage } from '../senders/line.js';

describe('LINE sender — text message', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ sentMessages: [{ id: 'line-msg-1' }] }),
      text: async () => '',
    });
  });

  it('sends a text message to LINE push API', async () => {
    const result = await sendLineMessage(
      'enc:my-token',
      'chat-id-1',
      { title: 'Hello', text: 'World' }
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.line.me/v2/bot/message/push');
    expect(init.method).toBe('POST');

    const body = JSON.parse(init.body as string) as { to: string; messages: Array<{ type: string; text?: string }> };
    expect(body.to).toBe('chat-id-1');
    expect(body.messages[0]?.type).toBe('text');
    expect(result.messageId).toBe('line-msg-1');
  });

  it('decrypts the encrypted token before sending', async () => {
    await sendLineMessage('enc:secret-token', 'chat-1', { title: '', text: 'Hi' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const authHeader = (init.headers as Record<string, string>)['Authorization'];
    expect(authHeader).toBe('Bearer secret-token');
    expect(authHeader).not.toContain('enc:');
  });

  it('prepends org name prefix when orgName is provided', async () => {
    await sendLineMessage('enc:tok', 'chat-1', { title: 'Title', text: 'Body' }, 'Acme Corp');

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { messages: Array<{ text?: string }> };
    expect(body.messages[0]?.text).toContain('[Acme Corp]');
  });

  it('includes both title and text in message text', async () => {
    await sendLineMessage('enc:tok', 'chat-1', { title: 'Announcement', text: 'Details here' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { messages: Array<{ text?: string }> };
    expect(body.messages[0]?.text).toContain('Announcement');
    expect(body.messages[0]?.text).toContain('Details here');
  });

  it('appends attachment URLs to message text', async () => {
    await sendLineMessage(
      'enc:tok',
      'chat-1',
      { title: 'Files', text: 'See below', attachmentUrls: ['https://r2.example.com/doc.pdf'] }
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { messages: Array<{ text?: string }> };
    expect(body.messages[0]?.text).toContain('https://r2.example.com/doc.pdf');
  });

  it('throws on LINE API error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({ message: 'Invalid token' }),
    });

    await expect(
      sendLineMessage('enc:bad-token', 'chat-1', { title: 'Hi', text: 'World' })
    ).rejects.toThrow('Line send error 400');
  });

  it('throws on 401 Unauthorized', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ message: 'Unauthorized' }),
    });

    await expect(
      sendLineMessage('enc:tok', 'chat-1', { title: 'Hi', text: 'World' })
    ).rejects.toThrow('Line send error 401');
  });
});

describe('LINE sender — Flex Message with ackUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ sentMessages: [{ id: 'flex-msg-1' }] }),
      text: async () => '',
    });
  });

  it('includes a flex message when ackUrl is provided', async () => {
    await sendLineMessage(
      'enc:tok',
      'chat-1',
      { title: 'Action', text: 'Please confirm' },
      undefined,
      'https://app.channelops.io/ack/abc123'
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { messages: Array<{ type: string }> };
    expect(body.messages).toHaveLength(2);
    expect(body.messages[1]?.type).toBe('flex');
  });

  it('flex message altText asks user to confirm', async () => {
    await sendLineMessage(
      'enc:tok',
      'chat-1',
      { title: 'Action', text: 'Confirm' },
      undefined,
      'https://app.channelops.io/ack/abc'
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { messages: Array<{ altText?: string }> };
    expect(body.messages[1]?.altText?.toLowerCase()).toContain('confirm');
  });

  it('flex message footer button links to ackUrl', async () => {
    const ackUrl = 'https://app.channelops.io/ack/xyz999';
    await sendLineMessage('enc:tok', 'chat-1', { title: 'A', text: 'B' }, undefined, ackUrl);

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const bodyStr = init.body as string;
    expect(bodyStr).toContain(ackUrl);
  });

  it('sends only one text message when no ackUrl', async () => {
    await sendLineMessage('enc:tok', 'chat-1', { title: 'Msg', text: 'Body' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { messages: unknown[] };
    expect(body.messages).toHaveLength(1);
  });

  it('returns empty messageId when sentMessages is missing', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
      text: async () => '',
    });

    const result = await sendLineMessage('enc:tok', 'chat-1', { title: 'Hi', text: 'There' });
    expect(result.messageId).toBe('');
  });
});
