import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendTelegramMessage } from '../senders/telegram.js';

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
      'chat not found',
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
