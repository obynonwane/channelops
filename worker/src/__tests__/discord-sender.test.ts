import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendDiscordMessage, pollDiscordReactions, forumPostTitle, editDiscordMessage } from '../senders/discord.js';

/** The calls that write to Discord; the read that finds the channel type is not one of them. */
const writes = () =>
  (mockFetch.mock.calls as Array<[string, RequestInit | undefined]>).filter(([, init]) => init?.method !== undefined);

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
    expect(writes()).toHaveLength(1);
    const [url, init] = writes()[0] as [string, RequestInit];
    expect(url).toContain('/channels/CH1/messages');
    const body = JSON.parse(init.body as string) as { embeds: Array<Record<string, unknown>> };
    expect(Array.isArray(body.embeds)).toBe(true);
    expect(body.embeds[0]!['description']).toBe('World');
    expect(result.messageId).toBe('msg-1');
  });

  it('posts to the channel id it is given and makes no publish call', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'NEWS1', { title: 'News', text: 'Body' });
    expect(writes()).toHaveLength(1);
    const [url] = writes()[0] as [string, RequestInit];
    expect(url).toBe('https://discord.com/api/v10/channels/NEWS1/messages');
    expect(url).not.toContain('crosspost');
  });

  it('sets embed title when title is provided', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: 'Q4 Update', text: 'Details' });
    const [, init] = writes()[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { embeds: Array<Record<string, unknown>> };
    expect(body.embeds[0]!['title']).toBe('Q4 Update');
  });

  it('uses burnt-orange embed color (#C84000)', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: '', text: 'Hi' });
    const [, init] = writes()[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { embeds: Array<Record<string, unknown>> };
    expect(body.embeds[0]!['color']).toBe(0xc84000);
  });

  it('sends Bot authorization header', async () => {
    await sendDiscordMessage('enc:MYTOKEN', 'CH1', { title: '', text: 'Hi' });
    const [, init] = writes()[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bot MYTOKEN');
  });

  it('places ✅ reaction when requestAck is true (bot mode)', async () => {
    // First call → send message, second → put reaction
    mockFetch.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PUT' ? { ok: true, json: async () => ({}), text: async () => '' } : msgResponse('999'),
    );

    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: '', text: 'Hi', requestAck: true });
    expect(writes()).toHaveLength(2);
    const [reactionUrl, reactionInit] = writes()[1] as [string, RequestInit];
    expect(reactionUrl).toContain('/reactions/');
    expect(reactionInit.method).toBe('PUT');
  });

  it('does not place reaction when requestAck is false', async () => {
    await sendDiscordMessage('enc:BOTTOKEN', 'CH1', { title: '', text: 'Hi', requestAck: false });
    expect(writes()).toHaveLength(1);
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

const typeOf = (type: number) => ({ ok: true, json: async () => ({ id: 'F1', type }) });

function routeByType(type: number, write: unknown = msgResponse('post-1')) {
  mockFetch.mockImplementation(async (_url: string, init?: RequestInit) =>
    init?.method === undefined ? typeOf(type) : init.method === 'PUT' ? msgResponse() : write,
  );
}

describe('Discord sender — every channel type', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['text', 0],
    ['voice', 2],
    ['announcement', 5],
    ['stage', 13],
  ])('posts a message to a %s channel', async (_name, type) => {
    routeByType(type, msgResponse('m1'));
    const result = await sendDiscordMessage('enc:T', 'C1', { title: 'Hi', text: 'Body' });
    expect(writes()[0]![0]).toBe('https://discord.com/api/v10/channels/C1/messages');
    expect(result.messageId).toBe('m1');
  });

  it.each([
    ['forum', 15],
    ['media', 16],
  ])('creates a post in a %s channel, stored by the post id', async (_name, type) => {
    routeByType(type);
    const result = await sendDiscordMessage('enc:T', 'C1', { title: 'Q4 Update', text: 'Body' });
    const [url, init] = writes()[0]!;
    expect(url).toBe('https://discord.com/api/v10/channels/C1/threads');
    expect(JSON.parse(init!.body as string)).toMatchObject({
      name: 'Q4 Update',
      message: { embeds: [{ description: 'Body' }] },
    });
    expect(result.messageId).toBe('post-1');
  });

  it('titles a post with the first line of the text when there is no title, cut to 100 characters', async () => {
    routeByType(15);
    await sendDiscordMessage('enc:T', 'C1', { title: '', text: `\n${'x'.repeat(150)}\nsecond` });
    const body = JSON.parse(writes()[0]![1]!.body as string) as { name: string };
    expect(body.name).toBe('x'.repeat(100));
  });

  it('sends a forum post with attachments as one multipart request holding the post and the message', async () => {
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === undefined && String(url).includes('f.test'))
        return { ok: true, blob: async () => new Blob(['a']) };
      return init?.method === undefined ? typeOf(15) : msgResponse('post-2');
    });
    await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B', attachmentUrls: ['https://f.test/a.png'] });
    const form = writes()[0]![1]!.body as FormData;
    expect(JSON.parse(String(form.get('payload_json')))).toMatchObject({
      name: 'T',
      message: { embeds: [{ description: 'B' }] },
    });
    expect((form.get('files[0]') as File).name).toBe('a.png');
  });

  it('puts the confirmation reaction on the post, using the post id as the channel id', async () => {
    routeByType(15);
    await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B', requestAck: true });
    expect(writes()[1]![0]).toContain('/channels/post-1/messages/post-1/reactions/');
  });

  it('puts the confirmation reaction on a text message in its own channel', async () => {
    routeByType(0, msgResponse('m9'));
    await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B', requestAck: true });
    expect(writes()[1]![0]).toContain('/channels/C1/messages/m9/reactions/');
  });

  describe('Confirm button', () => {
    const ask = { requestAck: true, confirmToken: 'tok123' };
    const button = { type: 1, components: [{ type: 2, style: 3, label: 'Confirm', custom_id: 'confirm:tok123' }] };

    afterEach(() => vi.unstubAllEnvs());

    it('is attached to a message when the live connection is on', async () => {
      vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
      routeByType(0);
      await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B', ...ask });
      expect(JSON.parse(writes()[0]![1]!.body as string)).toMatchObject({ components: [button] });
    });

    it('is attached to a forum post inside its first message', async () => {
      vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
      routeByType(15);
      await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B', ...ask });
      expect(JSON.parse(writes()[0]![1]!.body as string)).toMatchObject({ message: { components: [button] } });
    });

    it('is attached to a message sent with an attachment', async () => {
      vi.stubEnv('DISCORD_GATEWAY_ENABLED', 'true');
      mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === undefined && String(url).includes('f.test'))
          return { ok: true, blob: async () => new Blob(['a']) };
        return init?.method === undefined ? typeOf(0) : msgResponse('m5');
      });
      await sendDiscordMessage('enc:T', 'C1', {
        title: 'T',
        text: 'B',
        attachmentUrls: ['https://f.test/a.png'],
        ...ask,
      });
      const form = writes()[0]![1]!.body as FormData;
      expect(JSON.parse(String(form.get('payload_json')))).toMatchObject({ components: [button] });
    });

    it.each([
      ['the live connection is off', { ...ask }, ''],
      ['no confirmation was asked for', { confirmToken: 'tok123' }, 'true'],
      ['there is no token', { requestAck: true }, 'true'],
      ['the connection is a webhook', { ...ask, isWebhookMode: true }, 'true'],
    ])('is not attached when %s', async (_why, extra, gateway) => {
      vi.stubEnv('DISCORD_GATEWAY_ENABLED', gateway);
      routeByType(0);
      mockFetch.mockResolvedValue(msgResponse());
      await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B', ...extra });
      expect(JSON.parse(writes()[0]![1]!.body as string)).not.toHaveProperty('components');
    });
  });

  it('says plainly that the bot cannot create posts, and does not fall back to a message', async () => {
    routeByType(15, { ok: false, status: 403, text: async () => 'Missing Permissions' });
    await expect(sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B' })).rejects.toThrow(
      'Forum posts need the ChannelOps bot to have permission to create posts. Connect this server again to grant it.',
    );
    expect(writes()).toHaveLength(1);
  });

  it('says plainly when a forum needs a tag', async () => {
    routeByType(15, { ok: false, status: 400, text: async () => '{"code": 40067}' });
    await expect(sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B' })).rejects.toThrow('needs a tag');
  });

  it('sends as a message when the channel type cannot be read', async () => {
    mockFetch.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === undefined ? { ok: false, status: 403 } : msgResponse('m2'),
    );
    const result = await sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B' });
    expect(writes()[0]![0]).toContain('/channels/C1/messages');
    expect(result.messageId).toBe('m2');
  });

  it('checks a forum post for confirmations through the post id when the channel id finds nothing', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'u1', bot: false }] });
    const result = await pollDiscordReactions('BOT', 'FORUM', 'post-1');
    expect(String(mockFetch.mock.calls[1]![0])).toContain('/channels/post-1/messages/post-1/reactions/');
    expect(result.hasAck).toBe(true);
  });
});

describe('Discord sender — review fixes', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not guess a text channel when the channel type lookup is rate limited', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 429 });
    await expect(sendDiscordMessage('enc:T', 'C1', { title: 'T', text: 'B' })).rejects.toThrow('could not tell');
    expect(writes()).toHaveLength(0);
  });

  it('cuts a post title by characters, not code units', () => {
    expect(Array.from(forumPostTitle('', '😀'.repeat(150))).length).toBe(100);
    expect(forumPostTitle('', '😀'.repeat(150))).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });

  const found = (embeds: unknown[]) => ({ ok: true, status: 200, json: async () => ({ embeds }) });

  it('edits the embed text, keeping its title and colour, and never sends content or buttons', async () => {
    mockFetch.mockResolvedValueOnce(found([{ type: 'rich', title: 'Hi', color: 123, description: 'old' }]));
    mockFetch.mockResolvedValueOnce({ ok: true });
    await editDiscordMessage('T', 'C1', 'M1', 'new');
    expect(String(mockFetch.mock.calls[0]![0])).toContain('/channels/C1/messages/M1');
    const [url, init] = writes()[0] as [string, RequestInit];
    expect(url).toContain('/channels/C1/messages/M1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({
      embeds: [{ type: 'rich', title: 'Hi', color: 123, description: 'new' }],
    });
  });

  it('edits a forum post through the post id', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });
    mockFetch.mockResolvedValueOnce(found([{ description: 'old' }]));
    mockFetch.mockResolvedValueOnce({ ok: true });
    await editDiscordMessage('T', 'FORUM', 'POST', 'new');
    expect(String(mockFetch.mock.calls[1]![0])).toContain('/channels/POST/messages/POST');
    expect(String(writes()[0]![0])).toContain('/channels/POST/messages/POST');
  });

  it('fails an edit that Discord refuses', async () => {
    mockFetch.mockResolvedValueOnce(found([{ description: 'old' }]));
    mockFetch.mockResolvedValueOnce({ ok: false, status: 403 });
    await expect(editDiscordMessage('T', 'C1', 'M1', 'x')).rejects.toThrow('403');
  });

  it('edits with a fresh embed when the bot may not read the message', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 403 });
    mockFetch.mockResolvedValueOnce({ ok: true });
    await editDiscordMessage('T', 'C1', 'M1', 'new');
    const body = JSON.parse((writes()[0]![1] as RequestInit).body as string) as {
      embeds: Array<{ description: string }>;
    };
    expect(body.embeds[0]!.description).toBe('new');
  });

  it('puts a corrected title above the text of a message with no embed', async () => {
    mockFetch.mockResolvedValueOnce(found([]));
    mockFetch.mockResolvedValueOnce({ ok: true });
    await editDiscordMessage('T', 'C1', 'M1', 'new', 'Better');
    expect(JSON.parse((writes()[0]![1] as RequestInit).body as string)).toEqual({ content: '**Better**\n\nnew' });
  });

  it('edits the content of a message with no embed, and drops link previews', async () => {
    mockFetch.mockResolvedValueOnce(found([{ type: 'link', url: 'https://x.test' }]));
    mockFetch.mockResolvedValueOnce({ ok: true });
    await editDiscordMessage('T', 'C1', 'M1', 'new');
    expect(JSON.parse((writes()[0]![1] as RequestInit).body as string)).toEqual({ content: 'new' });

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(found([{ title: 'T', description: 'old' }, { type: 'link' }]));
    mockFetch.mockResolvedValueOnce({ ok: true });
    await editDiscordMessage('T', 'C1', 'M1', 'new');
    const body = JSON.parse((writes()[0]![1] as RequestInit).body as string) as { embeds: unknown[] };
    expect(body.embeds).toHaveLength(1);
  });

  it('fails when the message cannot be read', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404 });
    await expect(editDiscordMessage('T', 'C1', 'M1', 'x')).rejects.toThrow('404');
  });
});
