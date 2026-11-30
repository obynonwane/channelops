import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const findLinkByShortCode = vi.fn();
const recordLinkClick = vi.fn();

vi.mock('../repositories/link-clicks.js', () => ({ findLinkByShortCode, recordLinkClick }));
vi.mock('../database.js', () => ({ getDb: () => ({}) }));

async function buildApp() {
  const { linkTrackingRoute } = await import('../routes/link-tracking.js');
  const app = new Hono();
  app.route('/r', linkTrackingRoute);
  return app;
}

describe('GET /r/:shortCode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('redirects to the original url and records the click', async () => {
    findLinkByShortCode.mockResolvedValueOnce({ originalUrl: 'https://example.com/a', firstClickedAt: null });
    const res = await (await buildApp()).request('/r/abc123');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://example.com/a');
    expect(recordLinkClick).toHaveBeenCalledWith(expect.anything(), 'abc123', null);
  });

  it('passes the first click time through so it is not overwritten', async () => {
    const first = new Date('2026-11-01T10:00:00Z');
    findLinkByShortCode.mockResolvedValueOnce({ originalUrl: 'https://example.com/a', firstClickedAt: first });
    await (await buildApp()).request('/r/abc123');
    expect(recordLinkClick).toHaveBeenCalledWith(expect.anything(), 'abc123', first);
  });

  it('answers 404 for an unknown code and records nothing', async () => {
    findLinkByShortCode.mockResolvedValueOnce(undefined);
    const res = await (await buildApp()).request('/r/abc123');
    expect(res.status).toBe(404);
    expect(recordLinkClick).not.toHaveBeenCalled();
  });

  it('answers 404 for a malformed code without touching the database', async () => {
    const res = await (await buildApp()).request('/r/a');
    expect(res.status).toBe(404);
    expect(findLinkByShortCode).not.toHaveBeenCalled();
  });
});
