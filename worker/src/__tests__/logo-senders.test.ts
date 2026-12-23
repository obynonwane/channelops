import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));
vi.mock('../lib/refresh-oauth-token.js', () => ({
  refreshTeamsToken: vi.fn().mockResolvedValue(null),
  refreshGoogleToken: vi.fn().mockResolvedValue(null),
}));
vi.mock('../db/index.js', () => ({ createDb: vi.fn(), channels: {}, channelHealth: {}, platformConnections: {} }));

import { sendTeamsMessage } from '../senders/teams.js';

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({}), text: async () => '1' });
});

describe('the saved logo reaches the senders that read it', () => {
  it('Teams cards carry the logo next to the display name', async () => {
    await sendTeamsMessage(
      'https://example.webhook.office.com/hook',
      { title: 'Hi', text: 'Body' },
      { displayName: 'Acme Corp', logoUrl: 'https://files.example.test/logos/org/1.png' },
    );
    const body = JSON.parse(String((mockFetch.mock.calls[0]![1] as { body: string }).body)) as {
      sections: { activityTitle?: string; activityImage?: string }[];
    };
    expect(body.sections[0]).toMatchObject({
      activityTitle: 'Acme Corp',
      activityImage: 'https://files.example.test/logos/org/1.png',
    });
  });

  it('Teams cards without a logo carry the name only', async () => {
    await sendTeamsMessage(
      'https://example.webhook.office.com/hook',
      { title: 'Hi', text: 'Body' },
      { displayName: 'Acme Corp' },
    );
    const body = JSON.parse(String((mockFetch.mock.calls[0]![1] as { body: string }).body)) as {
      sections: { activityImage?: string }[];
    };
    expect(body.sections[0]!.activityImage).toBeUndefined();
  });
});
