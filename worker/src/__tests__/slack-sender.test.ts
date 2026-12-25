import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockPostMessage, mockFilesUploadV2 } = vi.hoisted(() => ({
  mockPostMessage: vi.fn(),
  mockFilesUploadV2: vi.fn(),
}));

vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['chat'] = { postMessage: mockPostMessage };
    this['filesUploadV2'] = mockFilesUploadV2;
  }),
}));

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => `decrypted:${s}`,
}));

const mockFetch = vi.hoisted(() => vi.fn());
vi.mock('../lib/safe-fetch.js', () => ({ safeFetch: mockFetch }));

import { sendSlackMessage } from '../senders/slack.js';
import { WebClient } from '@slack/web-api';
import { DeadChannelError } from '../lib/send-errors.js';

describe('Slack sender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPostMessage.mockResolvedValue({ ok: true, ts: '1234567890.123' });
    mockFilesUploadV2.mockResolvedValue({ ok: true });
  });

  it('sends a message and returns ts as messageId', async () => {
    const result = await sendSlackMessage('enc:token', 'C123', { title: 'Hello', text: 'World' });
    expect(mockPostMessage).toHaveBeenCalledOnce();
    const args = mockPostMessage.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['channel']).toBe('C123');
    expect(args['text']).toContain('Hello');
    expect(args['text']).toContain('World');
    expect(result.messageId).toBe('1234567890.123');
  });

  it('formats title in bold mrkdwn', async () => {
    await sendSlackMessage('enc:token', 'C123', { title: 'Q4 Update', text: 'Details here' });
    const args = mockPostMessage.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['text']).toContain('*Q4 Update*');
  });

  it('sends just the text when no title', async () => {
    await sendSlackMessage('enc:token', 'C123', { title: '', text: 'Plain message' });
    const args = mockPostMessage.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['text']).toBe('Plain message');
  });

  it('passes branding username and icon_url when provided', async () => {
    await sendSlackMessage(
      'enc:token',
      'C123',
      { title: 'Hi', text: 'Body' },
      {
        displayName: 'Acme Corp',
        logoUrl: 'https://cdn.example.com/logo.png',
      },
    );
    const args = mockPostMessage.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['username']).toBe('Acme Corp');
    expect(args['icon_url']).toBe('https://cdn.example.com/logo.png');
  });

  it('omits username and icon_url when branding not provided', async () => {
    await sendSlackMessage('enc:token', 'C123', { title: 'Hi', text: 'Body' });
    const args = mockPostMessage.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['username']).toBeUndefined();
    expect(args['icon_url']).toBeUndefined();
  });

  it('throws when Slack API returns ok: false', async () => {
    mockPostMessage.mockResolvedValue({ ok: false, error: 'channel_not_found' });
    await expect(sendSlackMessage('enc:token', 'CBAD', { title: 'Hi', text: 'Body' })).rejects.toThrow(
      'Slack could not find this channel',
    );
  });

  it('decrypts the token before constructing WebClient', async () => {
    await sendSlackMessage('enc:mytoken', 'C123', { title: '', text: 'Hi' });
    expect(WebClient).toHaveBeenCalledWith('decrypted:enc:mytoken', { rejectRateLimitedCalls: true });
  });

  it('uploads attachments after message send', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Buffer.from('file-bytes').buffer,
    });
    await sendSlackMessage('enc:token', 'C123', {
      title: 'Files',
      text: 'See attached',
      attachmentUrls: ['https://r2.example.com/report.pdf'],
    });
    expect(mockFilesUploadV2).toHaveBeenCalledOnce();
    const uploadArgs = mockFilesUploadV2.mock.calls[0]![0] as Record<string, unknown>;
    expect(uploadArgs['channel_id']).toBe('C123');
    expect(uploadArgs['filename']).toBe('report.pdf');
  });

  it('still returns messageId if file upload fails', async () => {
    mockFetch.mockResolvedValue({ ok: false });
    const result = await sendSlackMessage('enc:token', 'C123', {
      title: 'Files',
      text: 'See attached',
      attachmentUrls: ['https://r2.example.com/broken.pdf'],
    });
    expect(result.messageId).toBe('1234567890.123');
  });

  describe('attachments that do not arrive', () => {
    it('says which attachment could not be fetched, by file name', async () => {
      mockFetch.mockResolvedValue({ ok: false });
      const result = await sendSlackMessage('enc:token', 'C123', {
        title: 'Files',
        text: 'See attached',
        attachmentUrls: ['https://r2.example.com/broken.pdf?sig=SECRET'],
      });
      expect(result.messageId).toBe('1234567890.123');
      expect(result.note).toBe('Sent, but 1 of 1 attachment did not arrive: broken.pdf.');
    });

    it('counts an upload that throws as a failed attachment', async () => {
      mockFetch.mockResolvedValue({ ok: true, arrayBuffer: async () => Buffer.from('x').buffer });
      mockFilesUploadV2.mockRejectedValue(new Error('upload failed'));
      const result = await sendSlackMessage('enc:token', 'C123', {
        title: 'Files',
        text: 'See attached',
        attachmentUrls: ['https://r2.example.com/a.pdf', 'https://r2.example.com/b.pdf'],
      });
      expect(result.note).toBe('Sent, but 2 of 2 attachments did not arrive: a.pdf, b.pdf.');
    });

    it('has no note when every attachment arrives, or there are none, and never shows a link', async () => {
      mockFetch.mockResolvedValue({ ok: true, arrayBuffer: async () => Buffer.from('x').buffer });
      const ok = await sendSlackMessage('enc:token', 'C123', {
        title: '',
        text: 'Hi',
        attachmentUrls: ['https://r2.example.com/a.pdf'],
      });
      expect(ok.note).toBeUndefined();
      expect((await sendSlackMessage('enc:token', 'C123', { title: '', text: 'Hi' })).note).toBeUndefined();

      mockFetch.mockResolvedValue({ ok: false });
      const failed = await sendSlackMessage('enc:token', 'C123', {
        title: '',
        text: 'Hi',
        attachmentUrls: ['https://r2.example.com/a.pdf?sig=SECRET'],
      });
      expect(failed.note).not.toContain('https://');
      expect(failed.note).not.toContain('SECRET');
    });
  });
});

describe('Slack sender: title and rate limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPostMessage.mockResolvedValue({ ok: true, ts: '1.1' });
  });

  it('escapes & < > and removes * in the title, and leaves the body alone', async () => {
    await sendSlackMessage('enc:t', 'C1', { title: 'A & <B> *x*', text: 'see <https://example.com|link> & *bold*' });
    const text = (mockPostMessage.mock.calls[0]![0] as Record<string, unknown>)['text'];
    expect(text).toBe('*A &amp; &lt;B&gt; x*\n\nsee <https://example.com|link> & *bold*');
  });

  it('says how long to wait when Slack keeps refusing because of its rate limit', async () => {
    mockPostMessage.mockRejectedValueOnce(
      Object.assign(new Error('A rate limit was exceeded'), {
        code: 'slack_webapi_rate_limited_error',
        retryAfter: 30,
      }),
    );
    await expect(sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' })).rejects.toThrow(
      'Slack asked us to wait 30 seconds before sending again.',
    );
  });

  it('passes any other Slack error through unchanged', async () => {
    mockPostMessage.mockRejectedValueOnce(new Error('boom'));
    await expect(sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' })).rejects.toThrow('boom');
  });
});

describe('Slack sender: review fixes', () => {
  const limited = (retryAfter?: number) =>
    Object.assign(new Error('rate'), { code: 'slack_webapi_rate_limited_error', retryAfter });

  beforeEach(() => {
    vi.clearAllMocks();
    mockPostMessage.mockResolvedValue({ ok: true, ts: '1.1' });
  });

  it('asks the Slack client to report a rate limit at once instead of waiting inside the job', async () => {
    await sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' });
    expect(WebClient).toHaveBeenCalledWith('decrypted:enc:t', { rejectRateLimitedCalls: true });
  });

  it('says "1 second", not "1 seconds"', async () => {
    mockPostMessage.mockRejectedValueOnce(limited(1));
    await expect(sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' })).rejects.toThrow(
      'Slack asked us to wait 1 second before sending again.',
    );
  });

  it('still gives a plain sentence when Slack gives no wait time', async () => {
    mockPostMessage.mockRejectedValueOnce(limited(undefined));
    await expect(sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' })).rejects.toThrow(
      'Slack asked us to wait before sending again.',
    );
  });

  it('keeps the title in one bold line, and leaves no bold marks for an empty title', async () => {
    await sendSlackMessage('enc:t', 'C1', { title: ' Maintenance\nwindow ', text: 'x' });
    await sendSlackMessage('enc:t', 'C1', { title: '***', text: 'x' });
    const texts = mockPostMessage.mock.calls.map((c) => (c[0] as Record<string, unknown>)['text']);
    expect(texts).toEqual(['*Maintenance window*\n\nx', 'x']);
  });
});

describe('Slack sender: a channel that is gone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['channel_not_found', 'is_archived', 'not_in_channel', 'token_revoked'])(
    'throws a DeadChannelError for %s, as the Slack client reports it',
    async (code) => {
      mockPostMessage.mockRejectedValueOnce(
        Object.assign(new Error(`An API error occurred: ${code}`), {
          code: 'slack_webapi_platform_error',
          data: { ok: false, error: code },
        }),
      );
      const err = await sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DeadChannelError);
      expect((err as Error).message).not.toContain(code);
    },
  );

  it('throws a DeadChannelError when Slack answers ok: false', async () => {
    mockPostMessage.mockResolvedValueOnce({ ok: false, error: 'is_archived' });
    await expect(sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' })).rejects.toBeInstanceOf(DeadChannelError);
  });

  it('leaves other Slack errors as they are', async () => {
    mockPostMessage.mockRejectedValueOnce(
      Object.assign(new Error('An API error occurred: msg_too_long'), {
        code: 'slack_webapi_platform_error',
        data: { ok: false, error: 'msg_too_long' },
      }),
    );
    const err = await sendSlackMessage('enc:t', 'C1', { title: 'T', text: 'x' }).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(DeadChannelError);
  });
});
