import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => new Proxy({}, { get: (_t, key) => (key === 'then' ? undefined : vi.fn()) }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { createLinearTicket } from '../processors/ack-escalation.js';

const opts = {
  teamId: 'team-1',
  partnerName: 'Acme',
  announcementTitle: 'Holiday hours',
  announcementUrl: 'https://app.example.com/a/1',
};

describe('createLinearTicket', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LINEAR_API_KEY', 'lin_key');
  });

  it('returns the ticket URL Linear answers with', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { issueCreate: { issue: { url: 'https://linear.app/t/1' } } } }),
    });
    expect(await createLinearTicket(opts)).toBe('https://linear.app/t/1');
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.linear.app/graphql');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('lin_key');
    expect(String(init.body)).toContain('Acme');
  });

  it('does nothing without an API key', async () => {
    vi.stubEnv('LINEAR_API_KEY', '');
    expect(await createLinearTicket(opts)).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns null when Linear answers with an error or the request fails', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false });
    expect(await createLinearTicket(opts)).toBeNull();
    mockFetch.mockRejectedValueOnce(new Error('network'));
    expect(await createLinearTicket(opts)).toBeNull();
  });

  it('returns null when the answer has no issue', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ data: { issueCreate: null } }) });
    expect(await createLinearTicket(opts)).toBeNull();
  });

  it('sends the partner and announcement names as variables, so a quote in a name cannot break the query', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ data: { issueCreate: { issue: { url: 'u' } } } }) });
    await createLinearTicket({ ...opts, partnerName: 'Acme "North"', announcementTitle: 'a\\b' });
    const body = JSON.parse(String((mockFetch.mock.calls[0] as [string, RequestInit])[1].body)) as {
      query: string;
      variables: { input: { title: string; description: string; teamId: string } };
    };
    expect(body.query).not.toContain('Acme');
    expect(body.variables.input.title).toBe('Ack escalation: Acme "North" — a\\b');
    expect(body.variables.input.teamId).toBe('team-1');
  });

  it('returns null when the answer is not JSON', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    expect(await createLinearTicket(opts)).toBeNull();
  });
});
