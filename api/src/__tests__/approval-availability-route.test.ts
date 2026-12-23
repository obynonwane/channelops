import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const usersFindFirst = vi.fn();
const usersFindMany = vi.fn();
const update = vi.fn();
const select = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({ query: { users: { findFirst: usersFindFirst, findMany: usersFindMany } }, update, select }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

const { approvalAvailabilityRoute } = await import('../routes/approval-availability.js');
const app = new Hono().route('/api/approval-availability', approvalAvailabilityRoute);
const patch = (body: unknown) =>
  app.request('/api/approval-availability', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => vi.clearAllMocks());

describe('GET /api/approval-availability', () => {
  it('reports available with no backup when nothing is set', async () => {
    usersFindFirst.mockResolvedValueOnce({ approvalUnavailableUntil: null, approvalBackupUserId: null });
    const body = await (await app.request('/api/approval-availability')).json();
    expect(body).toEqual({ available: true, unavailableUntil: null, backupUser: null });
  });

  it('reports unavailable until a future date and names the backup', async () => {
    const until = new Date(Date.now() + 86_400_000);
    usersFindFirst
      .mockResolvedValueOnce({ approvalUnavailableUntil: until, approvalBackupUserId: 'user-2' })
      .mockResolvedValueOnce({ id: 'user-2', name: 'Sam', email: 'sam@example.com' });
    const body = await (await app.request('/api/approval-availability')).json();
    expect(body).toEqual({
      available: false,
      unavailableUntil: until.toISOString(),
      backupUser: { id: 'user-2', name: 'Sam', email: 'sam@example.com' },
    });
  });

  it('is available again once the date has passed, and 404s for an unknown user', async () => {
    usersFindFirst.mockResolvedValueOnce({
      approvalUnavailableUntil: new Date(Date.now() - 1000),
      approvalBackupUserId: null,
    });
    expect(((await (await app.request('/api/approval-availability')).json()) as { available: boolean }).available).toBe(
      true,
    );
    usersFindFirst.mockResolvedValueOnce(undefined);
    expect((await app.request('/api/approval-availability')).status).toBe(404);
  });
});

describe('PATCH /api/approval-availability', () => {
  it('rejects a backup who is not another member of the organisation, changing nothing', async () => {
    usersFindFirst.mockResolvedValueOnce(undefined);
    const res = await patch({ backupUserId: '11111111-1111-4111-8111-111111111111' });
    expect(res.status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });

  it('saves the date and backup for the signed-in user', async () => {
    usersFindFirst.mockResolvedValueOnce({ id: '11111111-1111-4111-8111-111111111111' });
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    const until = '2030-01-01T00:00:00.000Z';
    const res = await patch({ unavailableUntil: until, backupUserId: '11111111-1111-4111-8111-111111111111' });
    expect(res.status).toBe(200);
    const set = calls.find(([m]) => m === 'set')?.[1][0];
    expect(set).toEqual({
      approvalUnavailableUntil: new Date(until),
      approvalBackupUserId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('clears the date when null is sent', async () => {
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    await patch({ unavailableUntil: null });
    expect(calls.find(([m]) => m === 'set')?.[1][0]).toEqual({ approvalUnavailableUntil: null });
  });
});

describe('GET /api/approval-availability/org-members', () => {
  it('lists the other members', async () => {
    select.mockImplementation(
      () => chain([{ id: 'user-2', name: 'Sam', email: 's@example.com', orgRole: null, sortKey: 'sam' }]).builder,
    );
    const body = (await (await app.request('/api/approval-availability/org-members')).json()) as { members: unknown[] };
    expect(body.members).toHaveLength(1);
  });
});
