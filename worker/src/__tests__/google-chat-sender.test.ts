import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../lib/refresh-oauth-token.js', () => ({
  refreshGoogleToken: vi.fn().mockResolvedValue(null),
  refreshTeamsToken: vi.fn().mockResolvedValue(null),
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  channels: {},
  channelHealth: {},
  platformConnections: {},
}));

import { sendGoogleChatMessage } from '../senders/google-chat.js';

describe('Google Chat sender — Card v2 format', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ name: 'spaces/ABC/messages/msg1' }),
      text: async () => '',
    });
  });

  it('sends a Card v2 payload via Chat API (oauth mode)', async () => {
    await sendGoogleChatMessage(
      '',
      { title: 'Hello', text: 'World' },
      {
        meta: {
          authType: 'oauth',
          spaceName: 'spaces/ABC',
          accessToken: 'tok',
          refreshToken: 'ref',
          expiresAt: Date.now() + 3600 * 1000,
        },
        decryptFn: (s: string) => s,
      },
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('spaces/ABC/messages');
    const body = JSON.parse(init.body as string) as { cardsV2?: unknown[] };
    expect(body.cardsV2).toBeDefined();
    expect(Array.isArray(body.cardsV2)).toBe(true);
    expect(body.cardsV2!.length).toBe(1);
  });

  it('includes title in card header', async () => {
    await sendGoogleChatMessage(
      '',
      { title: 'Weekly update', text: 'Summary' },
      {
        meta: {
          authType: 'oauth',
          spaceName: 'spaces/XYZ',
          accessToken: 'tok',
          refreshToken: 'ref',
          expiresAt: Date.now() + 3600 * 1000,
        },
        decryptFn: (s: string) => s,
      },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const bodyStr = init.body as string;
    expect(bodyStr).toContain('Weekly update');
    expect(bodyStr).toContain('Summary');
  });

  it('includes attachment buttonList in card when attachmentUrls provided', async () => {
    await sendGoogleChatMessage(
      '',
      { title: 'Files', text: 'See attached', attachmentUrls: ['https://r2.example.com/doc.pdf'] },
      {
        meta: {
          authType: 'oauth',
          spaceName: 'spaces/ABC',
          accessToken: 'tok',
          refreshToken: 'ref',
          expiresAt: Date.now() + 3600 * 1000,
        },
        decryptFn: (s: string) => s,
      },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const bodyStr = init.body as string;
    expect(bodyStr).toContain('buttonList');
    expect(bodyStr).toContain('doc.pdf');
  });

  it('no cardsV2 in webhook mode — uses plain text', async () => {
    await sendGoogleChatMessage('https://chat.googleapis.com/v1/spaces/ABC/messages?key=xxx', {
      title: 'Update',
      text: 'Body text',
    });

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://chat.googleapis.com/v1/spaces/ABC/messages?key=xxx');
    const body = JSON.parse(init.body as string) as { text: string; cardsV2?: unknown };
    expect(body.text).toContain('Body text');
    expect(body.cardsV2).toBeUndefined();
  });

  it('returns the message name as messageId', async () => {
    const result = await sendGoogleChatMessage(
      '',
      { title: '', text: 'Hello' },
      {
        meta: {
          authType: 'oauth',
          spaceName: 'spaces/ABC',
          accessToken: 'tok',
          refreshToken: 'ref',
          expiresAt: Date.now() + 3600 * 1000,
        },
        decryptFn: (s: string) => s,
      },
    );

    expect(result.messageId).toBe('spaces/ABC/messages/msg1');
  });
});
