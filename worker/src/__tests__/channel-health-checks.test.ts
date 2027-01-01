import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../lib/safe-fetch.js', () => ({ safeFetch: (url: string) => fetch(url) }));

import { checkDiscordToken, checkSlackChannel, checkTelegramChat } from '../lib/channel-health-checks.js';

const answer = (body: Record<string, unknown>) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  mockFetch.mockReset();
});

describe('checkSlackChannel', () => {
  it('is healthy for a channel that exists and is not archived', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: true, channel: { id: 'C1', is_archived: false } }));
    await expect(checkSlackChannel('xoxb', 'C1')).resolves.toBe('healthy');
  });

  it('is gone for an archived channel', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: true, channel: { id: 'C1', is_archived: true } }));
    await expect(checkSlackChannel('xoxb', 'C1')).resolves.toBe('gone');
  });

  it('is gone when Slack cannot find the channel and the app can read both kinds of channel', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error: 'channel_not_found' }));
    await expect(checkSlackChannel('xoxb', 'C1', ['channels:read', 'groups:read'])).resolves.toBe('gone');
  });

  it('does not call a channel gone when the app cannot read private channels, because Slack answers the same for those', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error: 'channel_not_found' }));
    await expect(checkSlackChannel('xoxb', 'C1', ['channels:read'])).resolves.toBe('unchecked');
  });

  it('cannot check a channel when the app lacks the permission', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error: 'missing_scope' }));
    await expect(checkSlackChannel('xoxb', 'C1')).resolves.toBe('unchecked');
  });

  it.each(['ratelimited', 'internal_error'])('is unknown for %s', async (error) => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error }));
    await expect(checkSlackChannel('xoxb', 'C1')).resolves.toBe('unknown');
  });

  it('is unknown when the call fails', async () => {
    mockFetch.mockRejectedValueOnce(new Error('network timeout'));
    await expect(checkSlackChannel('xoxb', 'C1')).resolves.toBe('unknown');
  });

  it('gives up on a call that hangs', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: true, channel: { is_archived: false } }));
    await checkSlackChannel('xoxb', 'C1');
    expect((mockFetch.mock.calls[0]![1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
    mockFetch.mockResolvedValueOnce(answer({ ok: true }));
    await checkTelegramChat('TOKEN', '-100');
    expect((mockFetch.mock.calls[1]![1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it('asks about the channel with the token in a header, not in the address', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: true, channel: { is_archived: false } }));
    await checkSlackChannel('xoxb-secret', 'C1');
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('conversations.info');
    expect(url).toContain('channel=C1');
    expect(url).not.toContain('xoxb-secret');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer xoxb-secret');
  });
});

describe('checkTelegramChat', () => {
  it('is healthy when getChat answers ok', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: true, result: { id: -100 } }));
    await expect(checkTelegramChat('TOKEN', '-100')).resolves.toBe('healthy');
  });

  it.each([
    [403, 'Forbidden: bot was kicked from the supergroup chat'],
    [400, 'Bad Request: chat not found'],
  ])('is gone for %i %s', async (error_code, description) => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error_code, description }));
    await expect(checkTelegramChat('TOKEN', '-100')).resolves.toBe('gone');
  });

  it('is unknown when the bot token is rejected, so a bad shared token disconnects no channel', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error_code: 401, description: 'Unauthorized' }));
    await expect(checkTelegramChat('TOKEN', '-100')).resolves.toBe('unknown');
  });

  it('is unknown for a rate limit or any other answer', async () => {
    mockFetch.mockResolvedValueOnce(answer({ ok: false, error_code: 429, description: 'Too Many Requests' }));
    await expect(checkTelegramChat('TOKEN', '-100')).resolves.toBe('unknown');
  });

  it('is unknown when the call fails or the answer is not JSON', async () => {
    mockFetch.mockRejectedValueOnce(new Error('network timeout'));
    await expect(checkTelegramChat('TOKEN', '-100')).resolves.toBe('unknown');
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('not json');
      },
    });
    await expect(checkTelegramChat('TOKEN', '-100')).resolves.toBe('unknown');
  });
});

describe('checkDiscordToken', () => {
  it('is healthy for a working bot token and gone when Discord rejects it', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200 });
    await expect(checkDiscordToken('BOT')).resolves.toBe('healthy');
    mockFetch.mockResolvedValueOnce({ ok: false, status: 401 });
    await expect(checkDiscordToken('BOT')).resolves.toBe('gone');
  });

  it('is unknown for a rate limit, a server error or a network failure', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 429 });
    await expect(checkDiscordToken('BOT')).resolves.toBe('unknown');
    mockFetch.mockResolvedValueOnce({ ok: false, status: 502 });
    await expect(checkDiscordToken('BOT')).resolves.toBe('unknown');
    mockFetch.mockRejectedValueOnce(new Error('timeout'));
    await expect(checkDiscordToken('BOT')).resolves.toBe('unknown');
  });

  it('checks a webhook address itself and calls a deleted webhook gone', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(checkDiscordToken('https://discord.com/api/webhooks/1/x', 'webhook')).resolves.toBe('gone');
    expect(String(mockFetch.mock.calls[0]![0])).toBe('https://discord.com/api/webhooks/1/x');
  });
});
