import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendTelegramMessage } from '../senders/telegram.js';
import { DeadChannelError } from '../lib/send-errors.js';

function makeOkResponse(messageId: number) {
  return {
    ok: true,
    json: async () => ({ ok: true, result: { message_id: messageId } }),
    text: async () => '',
  };
}

describe('Telegram sender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(makeOkResponse(42));
  });

  it('sends a message and returns message_id as string', async () => {
    const result = await sendTelegramMessage('enc:BOT_TOKEN', '-100123', { title: 'Hello', text: 'World' });
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(result.messageId).toBe('42');
  });

  it('calls sendMessage endpoint with correct bot token', async () => {
    await sendTelegramMessage('enc:MY_TOKEN', '-100456', { title: '', text: 'Hi' });
    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('botMY_TOKEN/sendMessage');
  });

  it('uses HTML parse_mode', async () => {
    await sendTelegramMessage('enc:TOK', '-100', { title: 'Title', text: 'Body' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body['parse_mode']).toBe('HTML');
  });

  it('wraps title in <b> tags', async () => {
    await sendTelegramMessage('enc:TOK', '-100', { title: 'Q4 Update', text: 'Body' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body['text']).toContain('<b>Q4 Update</b>');
  });

  it('prefixes org display name in bold when branding provided', async () => {
    await sendTelegramMessage('enc:TOK', '-100', { title: 'Update', text: 'Body' }, { displayName: 'Acme' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body['text']).toContain('<b>Acme</b>');
  });

  it('HTML-escapes < > & in the title', async () => {
    // The sender escapes title and org prefix only; payload.text is passed through as-is
    await sendTelegramMessage('enc:TOK', '-100', { title: '<script>', text: 'plain body' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body['text']).not.toContain('<script>');
    expect(body['text']).toContain('&lt;script&gt;');
  });

  it('falls back to TELEGRAM_BOT_TOKEN env var when no encrypted token given', async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'ENV_TOKEN');
    await sendTelegramMessage(undefined, '-100', { title: '', text: 'Hi' });
    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('botENV_TOKEN/sendMessage');
    vi.unstubAllEnvs();
  });

  it('throws when Telegram API returns ok: false', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, description: 'chat not found' }),
    });
    await expect(sendTelegramMessage('enc:TOK', 'BAD_CHAT', { title: '', text: 'Hi' })).rejects.toThrow(
      'Telegram could not find this chat',
    );
  });

  it('sends photo for image attachments', async () => {
    // First call → sendMessage, second → sendPhoto
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(1))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}), text: async () => '' });

    await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'See image',
      attachmentUrls: ['https://cdn.example.com/photo.png'],
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [photoUrl] = mockFetch.mock.calls[1] as [string, RequestInit];
    expect(photoUrl).toContain('sendPhoto');
  });

  it('sends document for non-image attachments', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(1))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}), text: async () => '' });

    await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'See doc',
      attachmentUrls: ['https://cdn.example.com/report.pdf'],
    });
    const [docUrl] = mockFetch.mock.calls[1] as [string, RequestInit];
    expect(docUrl).toContain('sendDocument');
  });

  it('still returns messageId if attachment send fails', async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(99)).mockRejectedValueOnce(new Error('network error'));
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'Hi',
      attachmentUrls: ['https://cdn.example.com/x.pdf'],
    });
    expect(result.messageId).toBe('99');
  });
});

describe('Telegram sender: Confirm button', () => {
  const bodyOf = () =>
    JSON.parse((mockFetch.mock.calls[0] as [string, RequestInit])[1].body as string) as Record<string, unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(makeOkResponse(42));
  });

  it('adds an inline Confirm button that carries the confirmation token', async () => {
    await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'B' }, undefined, { ackToken: 'tok123' });

    expect(bodyOf()['reply_markup']).toEqual({
      inline_keyboard: [[{ text: 'Confirm', callback_data: 'ack:tok123' }]],
    });
  });

  it('sends no button when no confirmation was asked for', async () => {
    await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'B' }, undefined, { ackToken: null });
    expect(bodyOf()['reply_markup']).toBeUndefined();

    mockFetch.mockClear();
    await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'B' });
    expect(bodyOf()['reply_markup']).toBeUndefined();
  });
});

describe('Telegram sender: attachments that do not arrive', () => {
  const failedAnswer = {
    ok: false,
    json: async () => ({ ok: false, description: 'Bad Request: wrong type of the web page content' }),
    text: async () => '',
  };
  const okAnswer = { ok: true, json: async () => ({ ok: true, result: {} }), text: async () => '' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says which attachment did not arrive, by file name, and still returns the message id', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(7))
      .mockResolvedValueOnce(okAnswer)
      .mockResolvedValueOnce(failedAnswer);
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'Two files',
      attachmentUrls: ['https://cdn.example.com/a.pdf', 'https://cdn.example.com/b.pdf?sig=SECRET'],
    });
    expect(result.messageId).toBe('7');
    expect(result.note).toBe('Sent, but 1 of 2 attachments did not arrive: b.pdf.');
  });

  it('counts a network error as a failed attachment', async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(7)).mockRejectedValueOnce(new Error('network down'));
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'One file',
      attachmentUrls: ['https://cdn.example.com/x.pdf'],
    });
    expect(result.note).toBe('Sent, but 1 of 1 attachment did not arrive: x.pdf.');
  });

  it('has no note when every attachment arrives, or there are none', async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(7)).mockResolvedValueOnce(okAnswer);
    const withFile = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'One file',
      attachmentUrls: ['https://cdn.example.com/x.pdf'],
    });
    expect(withFile.note).toBeUndefined();

    mockFetch.mockResolvedValueOnce(makeOkResponse(8));
    expect((await sendTelegramMessage('enc:TOK', '-100', { title: '', text: 'Just text' })).note).toBeUndefined();
  });

  it('never puts a link or a token in the note', async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(7)).mockResolvedValueOnce(failedAnswer);
    const result = await sendTelegramMessage('enc:SECRET-BOT-TOKEN', '-100', {
      title: '',
      text: 'One file',
      attachmentUrls: ['https://cdn.example.com/x.pdf?sig=SECRET-SIGNATURE'],
    });
    expect(result.note).not.toContain('https://');
    expect(result.note).not.toContain('SECRET');
  });

  it('sends an image as a photo even when its link carries a signature after the file name', async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(7)).mockResolvedValueOnce(okAnswer);
    await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'A chart',
      attachmentUrls: ['https://cdn.example.com/chart.png?X-Amz-Signature=abc'],
    });
    expect(String((mockFetch.mock.calls[1] as [string])[0])).toContain('sendPhoto');
  });
});

describe('Telegram sender: long messages, unreadable formatting and rate limits', () => {
  const sentBodies = () => mockFetch.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)));
  const answer = (status: number, body: Record<string, unknown>) => ({
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => '',
  });
  const unreadable = answer(400, {
    ok: false,
    error_code: 400,
    description: 'Bad Request: can\'t parse entities: Unsupported start tag "x" at byte offset 3',
  });

  beforeEach(() => {
    mockFetch.mockReset();
    vi.useRealTimers();
  });

  it('sends a long message as several messages in order, with the title first and the Confirm button last', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(11))
      .mockResolvedValueOnce(makeOkResponse(12))
      .mockResolvedValueOnce(makeOkResponse(13));
    const result = await sendTelegramMessage(
      'enc:TOK',
      '-100',
      { title: 'Big news', text: ['A'.repeat(3000), 'B'.repeat(3000), 'C'.repeat(3000)].join('\n\n') },
      { displayName: 'Acme' },
      { ackToken: 'tok123' },
    );

    const bodies = sentBodies();
    expect(bodies).toHaveLength(3);
    expect(bodies[0].text).toContain('<b>Acme</b>');
    expect(bodies[0].text).toContain('<b>Big news</b>');
    expect(bodies[1].text).not.toContain('Big news');
    expect(bodies[2].text).not.toContain('Big news');
    expect(bodies[0].text).toContain('AAA');
    expect(bodies[1].text).toContain('BBB');
    expect(bodies[2].text).toContain('CCC');
    expect(bodies[0].reply_markup).toBeUndefined();
    expect(bodies[1].reply_markup).toBeUndefined();
    expect(bodies[2].reply_markup.inline_keyboard[0][0].callback_data).toBe('ack:tok123');
    for (const body of bodies) expect(body.text.length).toBeLessThanOrEqual(4096);
    expect(result.messageId).toBe('11');
  });

  it('escapes a stray < in the body so Telegram can read it', async () => {
    mockFetch.mockResolvedValueOnce(makeOkResponse(1));
    await sendTelegramMessage('enc:TOK', '-100', { title: '', text: 'if a < b then <div>x</div>' });
    expect(sentBodies()[0].text).toBe('if a &lt; b then &lt;div&gt;x&lt;/div&gt;');
  });

  it('resends a part as plain text when Telegram cannot read the formatting, and says so', async () => {
    mockFetch.mockResolvedValueOnce(unreadable).mockResolvedValueOnce(makeOkResponse(5));
    const result = await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: '<b>Hello</b> a &amp; b' });

    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[0].parse_mode).toBe('HTML');
    expect(bodies[1].parse_mode).toBeUndefined();
    expect(bodies[1].text).toBe('T\n\nHello a & b');
    expect(result.messageId).toBe('5');
    expect(result.note).toContain('Sent as plain text, because Telegram could not read the formatting.');
  });

  it('waits for a short rate limit and sends again', async () => {
    vi.useFakeTimers();
    mockFetch
      .mockResolvedValueOnce(
        answer(429, {
          ok: false,
          error_code: 429,
          description: 'Too Many Requests: retry after 2',
          parameters: { retry_after: 2 },
        }),
      )
      .mockResolvedValueOnce(makeOkResponse(9));
    const sending = sendTelegramMessage('enc:TOK', '-100', { title: '', text: 'Hi' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1100);
    expect((await sending).messageId).toBe('9');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('fails with a plain message when Telegram asks for a long wait, without waiting', async () => {
    mockFetch.mockResolvedValueOnce(
      answer(429, {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests: retry after 120',
        parameters: { retry_after: 120 },
      }),
    );
    await expect(sendTelegramMessage('enc:TOK', '-100', { title: '', text: 'Hi' })).rejects.toThrow(
      'Telegram asked us to wait 120 seconds before sending again.',
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('gives up after three rate-limited tries', async () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue(
      answer(429, {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests: retry after 1',
        parameters: { retry_after: 1 },
      }),
    );
    const sending = sendTelegramMessage('enc:TOK', '-100', { title: '', text: 'Hi' });
    const outcome = expect(sending).rejects.toThrow('Telegram asked us to wait 1 seconds before sending again.');
    await vi.advanceTimersByTimeAsync(5000);
    await outcome;
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('reports the parts that did not arrive, instead of failing a message that was partly sent', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(21))
      .mockResolvedValueOnce(answer(403, { ok: false, error_code: 403, description: 'Forbidden: bot was kicked' }));
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: ['A'.repeat(3000), 'B'.repeat(3000)].join('\n\n'),
    });
    expect(result.messageId).toBe('21');
    expect(result.note).toBe(
      'Sent, but part 2 of 2 did not arrive: The bot was removed from this Telegram group or blocked. Add it again to send here.',
    );
  });

  it('fails clearly, and sends nothing, when there is no text at all', async () => {
    await expect(sendTelegramMessage('enc:TOK', '-100', { title: '', text: '  ' })).rejects.toThrow(
      'This announcement has no text to send to Telegram.',
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('Telegram sender: review fixes', () => {
  const fail = (status: number, body: Record<string, unknown>) => ({
    ok: false,
    status,
    json: async () => body,
    text: async () => '',
  });

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('says the Confirm button did not arrive when a later part fails', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(11))
      .mockResolvedValueOnce(fail(403, { ok: false, error_code: 403, description: 'Forbidden: bot was kicked' }));
    const result = await sendTelegramMessage(
      'enc:TOK',
      '-100',
      { title: '', text: ['A'.repeat(3000), 'B'.repeat(3000)].join('\n\n') },
      undefined,
      { ackToken: 'tok' },
    );
    expect(result.note).toContain('part 2 of 2 did not arrive');
    expect(result.note).toContain('The Confirm button did not arrive.');
  });

  it('gives a plain sentence when Telegram answers with something that is not JSON', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('not json');
      },
      text: async () => '',
    });
    await expect(sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'hi' })).rejects.toThrow(
      'Telegram send error: Telegram did not give a reason',
    );
  });

  it('does not send a message that has only a title', async () => {
    await expect(sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: '   ' })).rejects.toThrow(
      'This announcement has no text to send to Telegram.',
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('Telegram sender: a chat that is gone', () => {
  const answer = (status: number, description: string) => ({
    ok: false,
    status,
    json: async () => ({ ok: false, error_code: status, description }),
    text: async () => '',
  });

  beforeEach(() => {
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [403, 'Forbidden: bot was kicked from the group chat'],
    [400, 'Bad Request: chat not found'],
    [400, 'Bad Request: group chat was upgraded to a supergroup chat'],
  ])('throws a DeadChannelError for %i %s', async (status, description) => {
    mockFetch.mockResolvedValueOnce(answer(status, description));
    const err = await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'hi' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DeadChannelError);
    expect((err as Error).message).not.toContain('Forbidden');
  });

  it("treats a 401 on an org's own bot as a revoked connection", async () => {
    mockFetch.mockResolvedValueOnce(answer(401, 'Unauthorized'));
    const err = await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'hi' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DeadChannelError);
    expect((err as DeadChannelError).scope).toBe('connection');
    expect((err as Error).message).toBe('Telegram no longer accepts this bot. Connect Telegram again to send here.');
  });

  it("does not blame a customer's connection when the shared bot gets a 401", async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'SHARED');
    mockFetch.mockResolvedValueOnce(answer(401, 'Unauthorized'));
    const err = await sendTelegramMessage(undefined, '-100', { title: 'T', text: 'hi' }).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(DeadChannelError);
    expect((err as Error).message).toContain('Telegram could not send this right now');
  });

  it('leaves other Telegram errors as they are', async () => {
    mockFetch.mockResolvedValueOnce(answer(400, 'Bad Request: message is too long'));
    const err = await sendTelegramMessage('enc:TOK', '-100', { title: 'T', text: 'hi' }).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(DeadChannelError);
  });
});

describe('Telegram sender: every part id, and attachments that wait out a rate limit', () => {
  const answer = (status: number, body: Record<string, unknown>) => ({
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => '',
  });
  const calledMethods = () => mockFetch.mock.calls.map((c) => String(c[0]).split('/').pop());

  beforeEach(() => {
    mockFetch.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the id of every part in order, and the first as messageId', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(11))
      .mockResolvedValueOnce(makeOkResponse(12))
      .mockResolvedValueOnce(makeOkResponse(13));
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: ['A'.repeat(3000), 'B'.repeat(3000), 'C'.repeat(3000)].join('\n\n'),
    });
    expect(result.messageId).toBe('11');
    expect(result.messageIds).toEqual(['11', '12', '13']);
  });

  it('lists only the parts that arrived when a later part fails', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(21))
      .mockResolvedValueOnce(answer(403, { ok: false, error_code: 403, description: 'Forbidden: bot was kicked' }));
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: ['A'.repeat(3000), 'B'.repeat(3000)].join('\n\n'),
    });
    expect(result.messageIds).toEqual(['21']);
  });

  it('waits out a short rate limit on an attachment and then sends it', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(31))
      .mockResolvedValueOnce(answer(429, { ok: false, error_code: 429, parameters: { retry_after: 2 } }))
      .mockResolvedValueOnce(makeOkResponse(32));
    const pending = sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'hi',
      attachmentUrls: ['https://cdn.example.com/a.png'],
    });
    await vi.advanceTimersByTimeAsync(2500);
    const result = await pending;
    expect(calledMethods()).toEqual(['sendMessage', 'sendPhoto', 'sendPhoto']);
    expect(result.note).toBeUndefined();
  });

  it('stops waiting once the attachments have used their total wait, and sends no more than it can', async () => {
    const limited = answer(429, { ok: false, error_code: 429, parameters: { retry_after: 50 } });
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(51))
      .mockResolvedValueOnce(limited)
      .mockResolvedValueOnce(makeOkResponse(52))
      .mockResolvedValueOnce(limited)
      .mockResolvedValueOnce(makeOkResponse(53))
      .mockResolvedValueOnce(limited);
    let settled = false;
    const pending = sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'hi',
      attachmentUrls: ['a', 'b', 'c', 'd'].map((n) => `https://cdn.example.com/${n}.png`),
    }).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(100_500);
    expect(settled).toBe(true);
    const result = await pending;
    expect(result.note).toContain('2 of 4 attachments did not arrive');
    expect(result.note).toContain('stopped waiting');
    expect(result.note).not.toContain('asked us to wait');
    expect(calledMethods()).toEqual(['sendMessage', 'sendPhoto', 'sendPhoto', 'sendPhoto', 'sendPhoto', 'sendPhoto']);
  });

  it('gives up on an attachment when Telegram asks for a long wait, and says how long', async () => {
    mockFetch
      .mockResolvedValueOnce(makeOkResponse(41))
      .mockResolvedValueOnce(answer(429, { ok: false, error_code: 429, parameters: { retry_after: 120 } }));
    const result = await sendTelegramMessage('enc:TOK', '-100', {
      title: '',
      text: 'hi',
      attachmentUrls: ['https://cdn.example.com/a.pdf'],
    });
    expect(calledMethods()).toEqual(['sendMessage', 'sendDocument']);
    expect(result.note).toContain('1 of 1 attachment did not arrive: a.pdf');
    expect(result.note).toContain('wait 120 seconds');
  });
});
