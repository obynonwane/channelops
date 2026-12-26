import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const announcementFindFirst = vi.fn();
const ackFindFirst = vi.fn();
const update = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({
    query: { announcements: { findFirst: announcementFindFirst }, announcementAcks: { findFirst: ackFindFirst } },
    update,
  }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', 'org_owner');
    await next();
  },
}));

vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canSeeSpace: async () => true,
  canOperateSpace: async () => true,
}));

const { ackConfigRoute } = await import('../routes/ack-config.js');
const app = new Hono().route('/api/announcements', ackConfigRoute);
const act = (action: string) =>
  app.request('/api/announcements/ann-1/ack/partner-1', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });

beforeEach(() => vi.clearAllMocks());

describe('PATCH /api/announcements/:id/ack/:partnerId', () => {
  it.each(['mark_done', 'remove', 'send_now'])(
    '%s is refused, and changes nothing, when the announcement belongs to another organisation',
    async (action) => {
      announcementFindFirst.mockResolvedValueOnce(undefined);
      expect((await act(action)).status).toBe(404);
      expect(ackFindFirst).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('marks the confirmation done for an announcement in the organisation', async () => {
    announcementFindFirst.mockResolvedValueOnce({ id: 'ann-1' });
    ackFindFirst.mockResolvedValueOnce({ id: 'ack-1', nudgeCount: 0 });
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await act('mark_done')).json()).toEqual({ ok: true, status: 'acknowledged' });
    expect(calls.find(([m]) => m === 'set')?.[1][0]).toMatchObject({ status: 'acknowledged', platform: 'manual' });
  });

  it('nudges by raising the count by one', async () => {
    announcementFindFirst.mockResolvedValueOnce({ id: 'ann-1' });
    ackFindFirst.mockResolvedValueOnce({ id: 'ack-1', nudgeCount: 2 });
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await act('send_now')).json()).toEqual({ ok: true, queued: true });
    expect(calls.find(([m]) => m === 'set')?.[1][0]).toEqual({ nudgeCount: 3 });
  });
});
