import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const findFirst = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: { users: { findFirst } } }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

const { presenceRoute } = await import('../routes/presence.js');
const app = new Hono().route('/api/presence', presenceRoute);

const post = (path: string, body: unknown) =>
  app.request(`/api/presence${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

async function firstEvent(announcementId: string) {
  const res = await app.request(`/api/presence/${announcementId}/stream`);
  const reader = res.body!.getReader();
  const { value } = await reader.read();
  await reader.cancel();
  return JSON.parse(
    new TextDecoder()
      .decode(value)
      .replace(/^data: /, '')
      .trim(),
  ) as {
    type: string;
    users: { userId: string; name: string; initials: string }[];
  };
}

beforeEach(() => vi.clearAllMocks());

describe('presence route', () => {
  it('joining adds the user with initials from the stored name', async () => {
    findFirst.mockResolvedValueOnce({ id: 'user-1', name: 'dana kim lee' });
    expect((await post('/join', { announcementId: 'a-1' })).status).toBe(200);
    const event = await firstEvent('a-1');
    expect(event.type).toBe('presence');
    expect(event.users).toEqual([expect.objectContaining({ userId: 'user-1', name: 'dana kim lee', initials: 'DK' })]);
  });

  it('falls back to "Team member" when the user row is missing', async () => {
    findFirst.mockResolvedValueOnce(undefined);
    await post('/join', { announcementId: 'a-2' });
    const event = await firstEvent('a-2');
    expect(event.users[0]).toMatchObject({ name: 'Team member', initials: 'TM' });
  });

  it('rejects a join without an announcement id and looks nothing up for leave or heartbeat', async () => {
    findFirst.mockResolvedValueOnce({ id: 'user-1', name: 'Dana' });
    expect((await post('/join', {})).status).toBe(400);
    findFirst.mockClear();
    expect((await post('/heartbeat', { announcementId: 'a-3' })).status).toBe(200);
    expect((await post('/leave', {})).status).toBe(200);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('leaving removes the user from the room', async () => {
    findFirst.mockResolvedValueOnce({ id: 'user-1', name: 'Dana' });
    await post('/join', { announcementId: 'a-4' });
    await post('/leave', { announcementId: 'a-4' });
    expect((await firstEvent('a-4')).users).toEqual([]);
  });
});
