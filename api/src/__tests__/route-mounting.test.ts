import { describe, it, expect, vi } from 'vitest';

// Only the route table is inspected. No request is made, so nothing touches a database, Redis or the network.
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../database.js', () => ({ getDb: vi.fn().mockReturnValue({}) }));

const { app } = await import('../app.js');

const strip = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
const handlersFor = (method: string, path: string) =>
  app.routes.filter((r) => r.method === method && strip(r.path) === path);

describe('route mounting', () => {
  it('serves the public platform name at /api/public/branding', () => {
    expect(handlersFor('GET', '/api/public/branding')).toHaveLength(1);
  });

  // Regression: a public handler once sat on GET /api/branding ahead of the signed-in org branding route,
  // so the org route never ran. Exactly one handler may answer this path, and it is the org route.
  it('has exactly one handler on GET /api/branding', () => {
    expect(handlersFor('GET', '/api/branding')).toHaveLength(1);
  });

  it('keeps the org branding sub-routes mounted', () => {
    // PATCH has a validator and a handler, so more than one entry is normal here.
    expect(handlersFor('PATCH', '/api/branding').length).toBeGreaterThan(0);
    expect(handlersFor('GET', '/api/branding/custom-domain').length).toBeGreaterThan(0);
  });
});
