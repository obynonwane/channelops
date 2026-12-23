import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('drizzle-orm', () => ({
  and: (...conditions: unknown[]) => conditions,
  eq: (column: string, value: string) => ({ column, value }),
  sql: () => undefined,
}));
vi.mock('../db/index.js', () => ({
  linkClicks: { announcementId: 'announcementId', channelId: 'channelId', originalUrl: 'originalUrl' },
}));

import { trackLinks } from '../lib/link-tracking.js';

type Row = { announcementId: string; channelId: string; originalUrl: string; shortCode: string };
type Condition = { column: keyof Row; value: string };
let rows: Row[] = [];

const db: Record<string, unknown> = {
  query: {
    linkClicks: {
      findFirst: async ({ where }: { where: Condition[] }) =>
        rows.find((row) => where.every(({ column, value }) => row[column] === value)),
    },
  },
  insert: () => ({
    values: async (row: Row) => {
      rows.push(row);
    },
  }),
  execute: async () => [],
  transaction: (fn: (tx: unknown) => unknown) => fn(db),
};
const track = (channelId: string, text: string) =>
  trackLinks(db as unknown as Parameters<typeof trackLinks>[0], { announcementId: 'a1', channelId }, text);

beforeEach(() => {
  rows = [];
  vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
  vi.stubEnv('APP_URL', '');
});

describe('trackLinks across channels', () => {
  it('gives each channel its own short link for the same address, so a click is credited to the right channel', async () => {
    const first = await track('c1', 'see https://a.example.com/x');
    const second = await track('c2', 'see https://a.example.com/x');
    expect(first).not.toBe(second);
    expect(rows.map((r) => r.channelId)).toEqual(['c1', 'c2']);
  });

  it('reuses the short link when the same channel sends again', async () => {
    const first = await track('c1', 'see https://a.example.com/x');
    const again = await track('c1', 'see https://a.example.com/x');
    expect(again).toBe(first);
    expect(rows).toHaveLength(1);
  });
});
