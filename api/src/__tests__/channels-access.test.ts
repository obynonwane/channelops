import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const state = { orgRole: 'org_admin' as string | null };
const canManage = vi.fn();
const memberships = vi.fn();
const unplaced = vi.fn();
const assign = vi.fn();
const placedIn = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('userId', 'user-1');
    c.set('orgId', 'org-1');
    c.set('orgRole', state.orgRole);
    await next();
  },
}));
vi.mock('../lib/space-access.js', async (orig) => ({
  ...(await orig<object>()),
  canManageSpace: canManage,
  canOperateSpace: canManage,
}));
vi.mock('../repositories/spaces.js', async (orig) => ({
  ...(await orig<object>()),
  getSpace: async () => ({ id: 'space-1' }),
  listUserSpaceIds: memberships,
}));
vi.mock('../repositories/channels.js', async (orig) => ({
  ...(await orig<object>()),
  getChannel: async () => ({ id: 'ch-1' }),
  getUnplacedChannels: unplaced,
  assignChannelToSpace: assign,
  listChannelSpaceIds: placedIn,
}));

const { channelsRoute } = await import('../routes/channels.js');
const app = new Hono().route('/api/channels', channelsRoute);
const postAssign = () =>
  app.request('/api/channels/ch-1/assign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ spaceId: '9b1d2c30-aaaa-4bbb-8ccc-ddddeeeeffff' }),
  });

beforeEach(() => {
  vi.resetAllMocks();
  state.orgRole = 'org_admin';
  canManage.mockResolvedValue(true);
  memberships.mockResolvedValue([]);
  unplaced.mockResolvedValue([{ id: 'ch-1', name: 'general' }]);
  assign.mockResolvedValue({ id: 'a-1' });
  placedIn.mockResolvedValue([]);
});

describe('putting a channel in a space', () => {
  it('is refused for someone who may not manage that space', async () => {
    canManage.mockResolvedValue(false);
    expect((await postAssign()).status).toBe(403);
    expect(assign).not.toHaveBeenCalled();
  });

  it('is refused when the channel already sits in a team the caller does not run', async () => {
    state.orgRole = null;
    placedIn.mockResolvedValue(['other-space']);
    canManage.mockImplementation(
      async (_db: unknown, _user: string, _role: unknown, spaceId: string) => spaceId !== 'other-space',
    );
    const res = await postAssign();
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toContain('belongs to another Space');
    expect(assign).not.toHaveBeenCalled();
  });

  it('lets someone who runs both teams move a placed channel', async () => {
    state.orgRole = null;
    placedIn.mockResolvedValue(['other-space']);
    expect((await postAssign()).status).toBe(201);
  });

  it('works for someone who may', async () => {
    expect((await postAssign()).status).toBe(201);
    expect(assign).toHaveBeenCalled();
  });
});

describe('listing channels in no space', () => {
  const list = async () =>
    ((await (await app.request('/api/channels/unplaced')).json()) as { channels: unknown[] }).channels;

  it('shows them to an organisation admin', async () => {
    expect(await list()).toHaveLength(1);
  });

  it('shows them to someone who is a space admin somewhere', async () => {
    state.orgRole = null;
    memberships.mockResolvedValue([{ spaceId: 's', role: 'space_admin' }]);
    expect(await list()).toHaveLength(1);
  });

  it('shows nothing to an operator or a viewer', async () => {
    state.orgRole = null;
    memberships.mockResolvedValue([{ spaceId: 's', role: 'viewer' }]);
    expect(await list()).toEqual([]);
    expect(unplaced).not.toHaveBeenCalled();
  });
});
