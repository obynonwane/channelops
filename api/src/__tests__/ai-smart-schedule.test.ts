import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getAnnouncement = vi.fn();
const listRecentAckTimes = vi.fn();

vi.mock('../repositories/announcements.js', () => ({ getAnnouncement, listRecentAckTimes }));
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

async function buildApp() {
  const { aiRoute } = await import('../routes/ai.js');
  const app = new Hono();
  app.route('/api/ai', aiRoute);
  return app;
}

const at = (hour: number) => ({ acknowledgedAt: new Date(Date.UTC(2026, 10, 1, hour, 0, 0)) });

describe('GET /api/ai/announcements/:id/smart-schedule', () => {
  beforeEach(() => vi.clearAllMocks());

  it('is scoped to the caller organisation and answers 404 when the announcement is not theirs', async () => {
    getAnnouncement.mockResolvedValueOnce(undefined);
    const res = await (await buildApp()).request('/api/ai/announcements/a1/smart-schedule');
    expect(res.status).toBe(404);
    expect(getAnnouncement).toHaveBeenCalledWith(expect.anything(), 'a1', 'org-1');
    expect(listRecentAckTimes).not.toHaveBeenCalled();
  });

  it('recommends the hour with the most acknowledgements', async () => {
    getAnnouncement.mockResolvedValueOnce({ id: 'a1' });
    listRecentAckTimes.mockResolvedValueOnce([at(14), at(14), at(14), at(9)]);
    const res = await (await buildApp()).request('/api/ai/announcements/a1/smart-schedule');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['recommendedHourUtc']).toBe(14);
    expect(body['confidence']).toBe('medium');
    expect(listRecentAckTimes).toHaveBeenCalledWith(expect.anything(), 'org-1', 500);
  });

  it('defaults to 09:00 UTC when there is no history', async () => {
    getAnnouncement.mockResolvedValueOnce({ id: 'a1' });
    listRecentAckTimes.mockResolvedValueOnce([]);
    const body = (await (await (await buildApp()).request('/api/ai/announcements/a1/smart-schedule')).json()) as Record<
      string,
      unknown
    >;
    expect(body['recommendedHourUtc']).toBe(9);
    expect(body['confidence']).toBe('none');
  });
});
