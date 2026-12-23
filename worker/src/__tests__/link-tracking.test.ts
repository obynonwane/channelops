import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({ linkClicks: {} }));

import { trackLinks } from '../lib/link-tracking.js';

const find = vi.fn();
const values = vi.fn();
const execute = vi.fn();
const db: Record<string, unknown> = {
  query: { linkClicks: { findFirst: find } },
  insert: () => ({ values }),
  execute,
  transaction: (fn: (tx: unknown) => unknown) => fn(db),
};
const run = (text: string) =>
  trackLinks(
    db as unknown as Parameters<typeof trackLinks>[0],
    { announcementId: 'a1', channelId: 'c1', partnerId: 'p1' },
    text,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
  vi.stubEnv('APP_URL', '');
  find.mockResolvedValue(undefined);
  values.mockResolvedValue([]);
  execute.mockResolvedValue([]);
});

describe('trackLinks', () => {
  it('returns text without links untouched and touches no table', async () => {
    expect(await run('no links here')).toBe('no links here');
    expect(execute).not.toHaveBeenCalled();
  });

  it('locks per announcement before looking links up', async () => {
    await run('see https://a.example.com/x');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('keeps trailing punctuation outside the link', async () => {
    const out = await run('Read https://a.example.com/x.');
    expect(values.mock.calls[0]![0]).toMatchObject({ originalUrl: 'https://a.example.com/x', partnerId: 'p1' });
    expect(out).toMatch(/^Read https:\/\/app\.example\.com\/c\/[\w-]+\.$/);
  });

  it('does not break a link that starts with another link', async () => {
    find.mockImplementation(({ where }: { where: unknown }) => {
      void where;
      return Promise.resolve(undefined);
    });
    const out = await run('https://a.example.com/x and https://a.example.com/x/y');
    const rows = values.mock.calls.map((c) => c[0] as { originalUrl: string; shortCode: string });
    expect(rows.map((r) => r.originalUrl)).toEqual(['https://a.example.com/x', 'https://a.example.com/x/y']);
    const [short, long] = rows.map((r) => `https://app.example.com/c/${r.shortCode}`);
    expect(out).toBe(`${short} and ${long}`);
  });

  it('uses the lookup short code and records nothing new', async () => {
    find.mockResolvedValue({ shortCode: 'abc' });
    expect(await run('https://a.example.com/x')).toBe('https://app.example.com/c/abc');
    expect(values).not.toHaveBeenCalled();
  });

  it('sends the text untracked when the database fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    execute.mockRejectedValue(new Error('db down'));
    expect(await run('https://a.example.com/x')).toBe('https://a.example.com/x');
  });
});
