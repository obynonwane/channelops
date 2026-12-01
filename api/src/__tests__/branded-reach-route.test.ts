import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const findFirst = vi.fn();
const insert = vi.fn();
const update = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({ query: { brandedReachSubscriptions: { findFirst } }, insert, update }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    await next();
  },
}));

const { brandedReachRoute } = await import('../routes/branded-reach.js');
const app = new Hono().route('/api/settings/branded-reach', brandedReachRoute);
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api/settings/branded-reach${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];

beforeEach(() => vi.clearAllMocks());

describe('branded reach settings', () => {
  it('reports no subscription, or returns the row', async () => {
    findFirst.mockResolvedValueOnce(undefined);
    expect(await (await send('GET', '')).json()).toEqual({ isActive: false, hasSubscription: false });
    findFirst.mockResolvedValueOnce({ orgId: 'org-1', isActive: true });
    expect(await (await send('GET', '')).json()).toEqual({ orgId: 'org-1', isActive: true, hasSubscription: true });
  });

  it('activate creates the subscription the first time and reactivates it after', async () => {
    findFirst.mockResolvedValueOnce(undefined);
    const created = chain(undefined);
    insert.mockReturnValueOnce(created.builder);
    expect((await send('POST', '/activate')).status).toBe(200);
    expect(created.calls.find(([m]) => m === 'values')?.[1][0]).toMatchObject({ orgId: 'org-1', isActive: true });

    findFirst.mockResolvedValueOnce({ isActive: false });
    const updated = chain(undefined);
    update.mockReturnValueOnce(updated.builder);
    expect((await send('POST', '/activate')).status).toBe(200);
    expect(setOf(updated.calls)).toMatchObject({ isActive: true });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('deactivate switches it off', async () => {
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect((await send('POST', '/deactivate')).status).toBe(200);
    expect(setOf(calls)).toEqual({ isActive: false });
  });

  it('refuses changes and sender submissions while the add-on is not active', async () => {
    findFirst.mockResolvedValue(undefined);
    expect((await send('PATCH', '', { showBrandInEmail: true })).status).toBe(403);
    expect((await send('POST', '/alpha-sender/submit', { senderId: 'Acme' })).status).toBe(403);
    findFirst.mockResolvedValue({ isActive: false });
    expect((await send('PATCH', '', { showBrandInEmail: true })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('saves only the fields sent, and clears the approval when the sender id changes', async () => {
    findFirst.mockResolvedValueOnce({ isActive: true, alphaSenderId: 'Old' });
    const first = chain(undefined);
    update.mockReturnValueOnce(first.builder);
    await send('PATCH', '', { showBrandInEmail: false, alphaSenderId: 'New', customEmailFooter: null });
    expect(setOf(first.calls)).toEqual({
      showBrandInEmail: false,
      customEmailFooter: null,
      alphaSenderId: 'New',
      alphaSenderApproved: false,
    });

    findFirst.mockResolvedValueOnce({ isActive: true, alphaSenderId: 'Same' });
    const second = chain(undefined);
    update.mockReturnValueOnce(second.builder);
    await send('PATCH', '', { alphaSenderId: 'Same' });
    expect(setOf(second.calls)).toEqual({ alphaSenderId: 'Same' });
  });

  it('approves a submitted sender id, and rejects one with symbols', async () => {
    findFirst.mockResolvedValueOnce({ isActive: true });
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect((await send('POST', '/alpha-sender/submit', { senderId: 'Acme' })).status).toBe(200);
    expect(setOf(calls)).toEqual({ alphaSenderId: 'Acme', alphaSenderApproved: true });
    expect((await send('POST', '/alpha-sender/submit', { senderId: 'Ac me!' })).status).toBe(400);
  });
});
