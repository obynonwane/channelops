import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getChannel = vi.fn();
const assignChannelToSpace = vi.fn();
const createChannelSpaceAssignment = vi.fn();
const getChannelSpaceAssignment = vi.fn();
const updateChannel = vi.fn();
const getSpace = vi.fn();
const getPartner = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canManageSpace: async () => true,
  canOperateSpace: async () => true,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getChannel,
  assignChannelToSpace,
  createChannelSpaceAssignment,
  getChannelSpaceAssignment,
  updateChannel,
  listChannelSpaceIds: async () => ['77777777-7777-4777-8777-777777777777'],
}));
vi.mock('../repositories/spaces.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getSpace }));
vi.mock('../repositories/partners.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getPartner }));

const { channelsRoute } = await import('../routes/channels.js');
const app = new Hono().route('/api/channels', channelsRoute);
const SPACE = '77777777-7777-4777-8777-777777777777';
const PARTNER = '88888888-8888-4888-8888-888888888888';
const send = (method: string, path: string, body: unknown) =>
  app.request(`/api/channels${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.resetAllMocks();
  getChannel.mockResolvedValue({ id: 'ch-1', orgId: 'org-1' });
  getSpace.mockResolvedValue({ id: SPACE, orgId: 'org-1' });
  getPartner.mockResolvedValue({ id: PARTNER, orgId: 'org-1', spaceId: SPACE });
  getChannelSpaceAssignment.mockResolvedValue(undefined);
  assignChannelToSpace.mockResolvedValue({ id: 'a-1' });
  createChannelSpaceAssignment.mockResolvedValue({ id: 'a-1' });
  updateChannel.mockResolvedValue({ id: 'ch-1' });
});

describe('POST /api/channels/:channelId/assign', () => {
  it("refuses a channel that is not in the caller's organisation", async () => {
    getChannel.mockResolvedValueOnce(undefined);
    expect((await send('POST', '/ch-9/assign', { spaceId: SPACE })).status).toBe(404);
    expect(getChannel).toHaveBeenCalledWith(expect.anything(), 'org-1', 'ch-9');
    expect(assignChannelToSpace).not.toHaveBeenCalled();
  });

  it("refuses a space that is not in the caller's organisation", async () => {
    getSpace.mockResolvedValueOnce(undefined);
    expect((await send('POST', '/ch-1/assign', { spaceId: SPACE })).status).toBe(404);
    expect(getSpace).toHaveBeenCalledWith(expect.anything(), SPACE, 'org-1');
    expect(assignChannelToSpace).not.toHaveBeenCalled();
  });

  it('assigns when both belong to the organisation', async () => {
    expect((await send('POST', '/ch-1/assign', { spaceId: SPACE })).status).toBe(201);
    expect(assignChannelToSpace).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/channels/:channelId/spaces', () => {
  it("refuses a space that is not in the caller's organisation, creating nothing", async () => {
    getSpace.mockResolvedValueOnce(undefined);
    expect((await send('POST', '/ch-1/spaces', { spaceId: SPACE })).status).toBe(404);
    expect(createChannelSpaceAssignment).not.toHaveBeenCalled();
  });

  it("adds the channel to the organisation's own space", async () => {
    expect((await send('POST', '/ch-1/spaces', { spaceId: SPACE })).status).toBe(201);
    expect(createChannelSpaceAssignment).toHaveBeenCalledTimes(1);
  });
});

describe('PATCH /api/channels/:channelId partnerId', () => {
  it("refuses a partner that is not in the caller's organisation, changing nothing", async () => {
    getPartner.mockResolvedValueOnce(undefined);
    expect((await send('PATCH', '/ch-1', { partnerId: PARTNER })).status).toBe(404);
    expect(getPartner).toHaveBeenCalledWith(expect.anything(), 'org-1', PARTNER);
    expect(updateChannel).not.toHaveBeenCalled();
  });

  it("accepts the organisation's own partner, and null to detach", async () => {
    expect((await send('PATCH', '/ch-1', { partnerId: PARTNER })).status).toBe(200);
    expect((await send('PATCH', '/ch-1', { partnerId: null })).status).toBe(200);
    expect(getPartner).toHaveBeenCalledTimes(1);
    expect(updateChannel).toHaveBeenCalledTimes(2);
  });
});
