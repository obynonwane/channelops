import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../lib/refresh-oauth-token.js', () => ({
  refreshTeamsToken: vi.fn().mockResolvedValue(null),
  refreshGoogleToken: vi.fn().mockResolvedValue(null),
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  channels: {},
  channelHealth: {},
  platformConnections: {},
}));

import { sendTeamsMessage } from '../senders/teams.js';

describe('Teams sender — Adaptive Card format', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'msg-1' }),
      text: async () => '',
    });
  });

  it('sends Adaptive Card via Graph API (oauth mode)', async () => {
    await sendTeamsMessage('', { title: 'Hello', text: 'World' }, undefined, {
      meta: {
        authType: 'oauth',
        teamId: 'team-1',
        channelId: 'chan-1',
        accessToken: 'tok',
        refreshToken: 'ref',
        expiresAt: Date.now() + 3600 * 1000,
      },
      decryptFn: (s: string) => s,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/messages');
    const body = JSON.parse(init.body as string) as {
      attachments: Array<{ contentType: string; content: { type: string; version: string } }>;
    };
    expect(body.attachments).toBeDefined();
    expect(body.attachments[0]!.contentType).toBe('application/vnd.microsoft.card.adaptive');
    expect(body.attachments[0]!.content.type).toBe('AdaptiveCard');
    expect(body.attachments[0]!.content.version).toBe('1.4');
  });

  it('includes title as TextBlock Bolder in card body', async () => {
    await sendTeamsMessage('', { title: 'Partner update', text: 'See the new docs' }, undefined, {
      meta: {
        authType: 'oauth',
        teamId: 'team-1',
        channelId: 'chan-1',
        accessToken: 'tok',
        refreshToken: 'ref',
        expiresAt: Date.now() + 3600 * 1000,
      },
      decryptFn: (s: string) => s,
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      attachments: Array<{ content: { body: Array<{ type: string; weight?: string; text: string }> } }>;
    };
    const cardBody = body.attachments[0]!.content.body;
    const titleBlock = cardBody.find((b) => b.weight === 'Bolder');
    expect(titleBlock).toBeDefined();
    expect(titleBlock?.text).toBe('Partner update');
  });

  it('includes attachment ActionSet items in card body', async () => {
    await sendTeamsMessage(
      '',
      { title: 'Files', text: 'Attached', attachmentUrls: ['https://r2.example.com/report.pdf'] },
      undefined,
      {
        meta: {
          authType: 'oauth',
          teamId: 'team-1',
          channelId: 'chan-1',
          accessToken: 'tok',
          refreshToken: 'ref',
          expiresAt: Date.now() + 3600 * 1000,
        },
        decryptFn: (s: string) => s,
      },
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const bodyStr = init.body as string;
    expect(bodyStr).toContain('ActionSet');
    expect(bodyStr).toContain('report.pdf');
  });

  it('sends MessageCard via webhook mode', async () => {
    await sendTeamsMessage('https://outlook.office.com/webhook/abc', { title: 'Update', text: 'Body text' });

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://outlook.office.com/webhook/abc');
    const body = JSON.parse(init.body as string) as { '@type': string };
    expect(body['@type']).toBe('MessageCard');
  });

  it('does not include HTML body in Graph API mode', async () => {
    await sendTeamsMessage('', { title: 'Test', text: 'Some message' }, undefined, {
      meta: {
        authType: 'oauth',
        teamId: 'team-1',
        channelId: 'chan-1',
        accessToken: 'tok',
        refreshToken: 'ref',
        expiresAt: Date.now() + 3600 * 1000,
      },
      decryptFn: (s: string) => s,
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { body?: unknown };
    // Adaptive Card doesn't use the `body: { contentType, content }` field
    expect(body.body).toBeUndefined();
  });
});
