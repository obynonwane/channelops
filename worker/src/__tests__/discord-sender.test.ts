import { describe, it, expect, vi, beforeEach } from 'vitest';

/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendDiscordMessage, pollDiscordReactions } from '../senders/discord.js';

function msgResponse(id = 'msg-1') {
  return { ok: true, json: async () => ({ id }), text: async () => '' };
}

describe('Discord sender — bot mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(msgResponse());
  });

  it('sends an embed (not plain text) and returns message id', async () => {
    const result = await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: 'Hello', text: 'World' });
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/channels/CH1/messages');
    const body = JSON.parse(init.body as string) as { embeds: Array<Record<string, unknown>> };
    expect(Array.isArray(body.embeds)).toBe(true);
    expect(body.embeds[0]!['description']).toBe('World');
    expect(result.messageId).toBe('msg-1');
  });

  it('posts to the channel id it is given and makes no publish call', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'NEWS1', { title: 'News', text: 'Body' });
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://discord.com/api/v10/channels/NEWS1/messages');
    expect(url).not.toContain('crosspost');
  });

  it('sets embed title when title is provided', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: 'Q4 Update', text: 'Details' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { embeds: Array<Record<string, unknown>> };
    expect(body.embeds[0]!['title']).toBe('Q4 Update');
  });

  it('uses burnt-orange embed color (#C84000)', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: '', text: 'Hi' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { embeds: Array<Record<string, unknown>> };
    expect(body.embeds[0]!['color']).toBe(0xc84000);
  });

  it('sends Bot authorization header', async () => {
    await sendDiscordMessage('enc:MYTOKEN', 'CH1', { title: '', text: 'Hi' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bot MYTOKEN');
  });

  it('places ✅ reaction when requestAck is true (bot mode)', async () => {
    // First call → send message, second → put reaction
    mockFetch
      .mockResolvedValueOnce(msgResponse('999'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}), text: async () => '' });

    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: '', text: 'Hi', requestAck: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [reactionUrl, reactionInit] = mockFetch.mock.calls[1] as [string, RequestInit];
    expect(reactionUrl).toContain('/reactions/');
    expect(reactionInit.method).toBe('PUT');
  });

  it('does not place reaction when requestAck is false', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: '', text: 'Hi', requestAck: false });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('throws on non-ok HTTP response', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, text: async () => 'Missing Permissions' });
    await expect(sendDiscordMessage('enc:BOTTOKEN', 'BADCH', { title: '', text: 'Hi' })).rejects.toThrow('403');
  });
});

describe('Discord sender — webhook mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(msgResponse('wh-msg'));
  });

  it('POSTs directly to the webhook URL (not channel API)', async () => {
    const webhookUrl = 'enc:https://discord.com/api/webhooks/123/abc';
    const result = await sendDiscordMessage(webhookUrl, 'CH1', {
      title: 'Hello',
      text: 'World',
      isWebhookMode: true,
    });
    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://discord.com/api/webhooks/123/abc');
    expect(result.messageId).toBe('wh-msg');
  });

  it('still sends embed in webhook mode', async () => {
    await sendDiscordMessage('enc:https://discord.com/api/webhooks/1/x', 'CH1', {
      title: 'T',
      text: 'B',
      isWebhookMode: true,
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { embeds: unknown[] };
    expect(Array.isArray(body.embeds)).toBe(true);
  });

  it('does not place ack reaction in webhook mode (no bot token)', async () => {
    await sendDiscordMessage('enc:https://discord.com/api/webhooks/1/x', 'CH1', {
      title: '',
      text: 'Hi',
      requestAck: true,
      isWebhookMode: true,
    });
    // Only one call — the message send, no reaction
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('pollDiscordReactions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns hasAck: true when non-bot user reacted', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => [{ id: 'user1', bot: false }],
    });
    const result = await pollDiscordReactions('BOT', 'CH1', 'msg1');
    expect(result.hasAck).toBe(true);
    expect(result.reactorIds).toContain('user1');
  });

  it('filters out bot reactions', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => [
        { id: 'bot-self', bot: true },
        { id: 'user1', bot: false },
      ],
    });
    const result = await pollDiscordReactions('BOT', 'CH1', 'msg1');
    expect(result.hasAck).toBe(true);
    expect(result.reactorIds).not.toContain('bot-self');
  });

  it('returns hasAck: false when only the bot has reacted', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => [{ id: 'bot-self', bot: true }],
    });
    const result = await pollDiscordReactions('BOT', 'CH1', 'msg1');
    expect(result.hasAck).toBe(false);
  });

  it('returns hasAck: false on non-ok response', async () => {
    mockFetch.mockResolvedValue({ ok: false });
    const result = await pollDiscordReactions('BOT', 'CH1', 'msg1');
    expect(result.hasAck).toBe(false);
    expect(result.reactorIds).toHaveLength(0);
  });
});

describe('Discord sender — attachments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('downloads each attachment and sends the embed and the files as one multipart request', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['a']) })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['c']) })
      .mockResolvedValueOnce(msgResponse());
    await sendDiscordMessage('enc:https://discord.com/api/webhooks/1/x', '', {
      title: 'T',
      text: 'body',
      attachmentUrls: ['https://f.test/a.png', 'https://f.test/missing.png', 'https://f.test/c.pdf'],
      isWebhookMode: true,
    });
    const [, init] = mockFetch.mock.calls[3] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(JSON.parse(String(form.get('payload_json')))).toMatchObject({ embeds: [{ description: 'body' }] });
    expect((form.get('files[0]') as File).name).toBe('a.png');
    expect((form.get('files[1]') as File).name).toBe('c.pdf');
    expect(form.get('files[2]')).toBeNull();
  });

  it('skips an attachment whose download throws and still sends the message', async () => {
    mockFetch.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(msgResponse());
    const result = await sendDiscordMessage('enc:https://discord.com/api/webhooks/1/x', '', {
      title: '',
      text: 'body',
      attachmentUrls: ['https://f.test/a.png'],
      isWebhookMode: true,
    });
    expect(result.messageId).toBe('msg-1');
    expect((mockFetch.mock.calls[1] as [string, RequestInit])[1].body).toBeInstanceOf(FormData);
  });
});
