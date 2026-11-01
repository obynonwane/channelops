/**
 * Unit tests for the Viber sender.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
  createDb: vi.fn(),
  channels: {},
  platformConnections: {},
}));

import { sendViberMessage } from '../senders/viber.js';

describe('Viber sender — text message', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 0, message_token: 42424242 }),
      text: async () => '',
    });
  });
  afterEach(() => {
    delete process.env['APP_NAME'];
  });

  it('sends a text message to Viber send_message API', async () => {
    const result = await sendViberMessage(
      'enc:viber-token',
      'user-id-1',
      { title: 'Hello', text: 'World' }
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://chatapi.viber.com/pa/send_message');
    expect(init.method).toBe('POST');

    const body = JSON.parse(init.body as string) as { receiver: string; type: string };
    expect(body.receiver).toBe('user-id-1');
    expect(body.type).toBe('text');
    expect(result.messageId).toBe('42424242');
  });

  it('decrypts the encrypted token and sends it in the X-Viber-Auth-Token header', async () => {
    await sendViberMessage('enc:my-viber-secret', 'uid', { title: '', text: 'Hi' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Viber-Auth-Token']).toBe('my-viber-secret');
    expect(headers['X-Viber-Auth-Token']).not.toContain('enc:');
  });

  it('uses orgName as sender name', async () => {
    await sendViberMessage('enc:tok', 'uid', { title: 'T', text: 'B' }, 'Acme Inc');

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { sender: { name: string } };
    expect(body.sender.name).toBe('Acme Inc');
  });

  it('falls back to APP_NAME env var for sender name when no orgName', async () => {
    process.env['APP_NAME'] = 'MyApp';
    await sendViberMessage('enc:tok', 'uid', { title: 'T', text: 'B' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { sender: { name: string } };
    expect(body.sender.name).toBe('MyApp');
  });

  it('falls back to ChannelOps when no orgName or APP_NAME', async () => {
    delete process.env['APP_NAME'];
    await sendViberMessage('enc:tok', 'uid', { title: 'T', text: 'B' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { sender: { name: string } };
    expect(body.sender.name).toBe('ChannelOps');
  });

  it('combines title and text in message body', async () => {
    await sendViberMessage('enc:tok', 'uid', { title: 'Announcement', text: 'Important update' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: string };
    expect(body.text).toContain('Announcement');
    expect(body.text).toContain('Important update');
  });

  it('appends attachment URLs to message text', async () => {
    await sendViberMessage(
      'enc:tok', 'uid',
      { title: 'Files', text: 'See below', attachmentUrls: ['https://r2.example.com/report.pdf'] }
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: string };
    expect(body.text).toContain('https://r2.example.com/report.pdf');
  });

  it('throws on Viber API HTTP error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({ status_message: 'Failed sender ID' }),
    });

    await expect(
      sendViberMessage('enc:tok', 'uid', { title: 'Hi', text: 'World' })
    ).rejects.toThrow('Viber send error 400');
  });

  it('throws on 401 Unauthorized', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ status_message: 'Unauthorized' }),
    });

    await expect(
      sendViberMessage('enc:tok', 'uid', { title: 'Hi', text: 'World' })
    ).rejects.toThrow('Viber send error 401');
  });
});

describe('Viber sender — Rich Message keyboard (ackUrl)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 0, message_token: 99991111 }),
      text: async () => '',
    });
  });

  it('includes keyboard with a "Confirm receipt" button when ackUrl is provided', async () => {
    await sendViberMessage(
      'enc:tok', 'uid',
      { title: 'Action', text: 'Please confirm' },
      undefined,
      'https://app.channelops.io/ack/xyz'
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      keyboard?: { Buttons: Array<{ ActionBody: string }> };
    };
    expect(body.keyboard).toBeDefined();
    expect(body.keyboard?.Buttons[0]?.ActionBody).toBe('https://app.channelops.io/ack/xyz');
  });

  it('keyboard button text is "Confirm receipt"', async () => {
    await sendViberMessage(
      'enc:tok', 'uid',
      { title: 'A', text: 'B' },
      undefined,
      'https://app.channelops.io/ack/abc'
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      keyboard: { Buttons: Array<{ Text: string }> };
    };
    expect(body.keyboard.Buttons[0]?.Text).toContain('Confirm');
  });

  it('does not include keyboard when ackUrl is not provided', async () => {
    await sendViberMessage('enc:tok', 'uid', { title: 'A', text: 'B' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { keyboard?: unknown };
    expect(body.keyboard).toBeUndefined();
  });

  it('returns message_token as messageId string', async () => {
    const result = await sendViberMessage(
      'enc:tok', 'uid',
      { title: 'A', text: 'B' },
      undefined,
      'https://app.channelops.io/ack/abc'
    );
    expect(result.messageId).toBe('99991111');
  });
});
