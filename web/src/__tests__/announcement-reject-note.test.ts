import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { announcements } from '../lib/api';

const mockFetch = vi.fn();

beforeEach(() => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => ({ status: 'draft' }) });
  vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('announcements.reject', () => {
  it('sends the note when one is given', async () => {
    await announcements.reject('a1', 'Please fix the date');
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/announcements\/a1\/reject$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ note: 'Please fix the date' });
  });

  it('sends no body when there is no note', async () => {
    await announcements.reject('a1');
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBeUndefined();
  });

  it('sends no body for an empty note', async () => {
    await announcements.reject('a1', '');
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBeUndefined();
  });
});
